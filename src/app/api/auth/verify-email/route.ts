import { AuthTokenType } from "@prisma/client";
import { AppError, handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { hashToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyEmailSchema } from "@/lib/validation";

async function verifyToken(rawToken: string) {
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const record = await prisma.authToken.findUnique({
    where: { tokenHash },
    include: { user: true }
  });

  if (
    !record ||
    record.type !== AuthTokenType.EMAIL_VERIFICATION ||
    record.usedAt !== null ||
    record.expiresAt.getTime() <= now.getTime()
  ) {
    throw new AppError(400, "INVALID_OR_EXPIRED_TOKEN", "Verification link is invalid or expired.");
  }

  await prisma.$transaction([
    prisma.authToken.update({
      where: { id: record.id },
      data: { usedAt: now }
    }),
    prisma.user.update({
      where: { id: record.userId },
      data: {
        emailVerifiedAt: record.user.emailVerifiedAt ?? now
      }
    })
  ]);

  return { verified: true, email: record.user.email };
}

export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, "auth:verify-email", { limit: 20, windowMs: 15 * 60_000 });
    const body = await parseJsonBody(request, verifyEmailSchema);
    const result = await verifyToken(body.token);
    return jsonOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, "auth:verify-email", { limit: 20, windowMs: 15 * 60_000 });
    const url = new URL(request.url);
    const parsed = verifyEmailSchema.safeParse({
      token: url.searchParams.get("token") ?? ""
    });
    if (!parsed.success) {
      throw new AppError(400, "INVALID_TOKEN", "Verification token is required.");
    }
    const result = await verifyToken(parsed.data.token);
    return jsonOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
