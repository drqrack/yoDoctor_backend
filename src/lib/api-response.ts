import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError, ZodSchema } from "zod";

export class AppError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function jsonOk<T>(data: T, status = 200, headers?: HeadersInit) {
  return NextResponse.json(data, { status, headers });
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
  headers?: HeadersInit
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {})
      }
    },
    { status, headers }
  );
}

export async function parseJsonBody<T>(request: Request, schema: ZodSchema<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    throw result.error;
  }
  return result.data;
}

export function isDatabaseOverlapError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // P2010 raw query failure or exclusion constraint violation surfaced by Postgres 23P01
    if (error.code === "P2010") {
      const msg = String(error.meta?.message ?? error.message);
      return msg.includes("23P01") || msg.includes("Booking_no_overlap_excl");
    }
  }
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("Booking_no_overlap_excl") ||
    message.includes("23P01") ||
    message.includes("conflicting key value violates exclusion constraint")
  );
}

export function handleApiError(error: unknown) {
  if (error instanceof AppError) {
    return jsonError(error.status, error.code, error.message, error.details);
  }

  if (error instanceof ZodError) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid request payload.", error.flatten());
  }

  if (isDatabaseOverlapError(error)) {
    return jsonError(
      409,
      "SLOT_UNAVAILABLE",
      "The selected studio slot is no longer available."
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return jsonError(409, "CONFLICT", "A record with this unique value already exists.", {
        target: error.meta?.target
      });
    }
    if (error.code === "P2025") {
      return jsonError(404, "NOT_FOUND", "Requested resource was not found.");
    }
  }

  console.error("[API Error]", error);
  return jsonError(500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred.");
}
