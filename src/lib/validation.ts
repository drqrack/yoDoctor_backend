import { BookingStatus } from "@prisma/client";
import { z } from "zod";

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  phone: z.string().trim().min(7).max(30).optional()
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(10).max(256)
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(255)
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10).max(256),
  password: z.string().min(8).max(128)
});

export const availabilityQuerySchema = z.object({
  sessionTypeId: z.string().trim().min(1),
  date: z.string().regex(dateRegex, "date must be in YYYY-MM-DD format")
});

export const createBookingSchema = z.object({
  sessionTypeId: z.string().trim().min(1),
  startAt: z.string().datetime({ offset: true }),
  artistName: z.string().trim().min(2).max(100),
  artistEmail: z.string().trim().email().max(255),
  artistPhone: z.string().trim().min(7).max(30),
  projectNotes: z.string().trim().max(2000).optional()
});

export const createSessionTypeSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(/^[a-z0-9-]+$/, "slug must contain lowercase letters, numbers, and hyphens"),
    description: z.string().trim().min(5).max(1000),
    durationMinutes: z.number().int().min(15).max(720),
    priceGHS: z.number().int().positive().max(100000),
    depositGHS: z.number().int().positive().max(100000),
    bufferMinutes: z.number().int().min(0).max(180).default(0),
    isActive: z.boolean().default(true)
  })
  .refine((data) => data.depositGHS <= data.priceGHS, {
    message: "depositGHS cannot exceed priceGHS",
    path: ["depositGHS"]
  });

export const updateSessionTypeSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .regex(/^[a-z0-9-]+$/)
      .optional(),
    description: z.string().trim().min(5).max(1000).optional(),
    durationMinutes: z.number().int().min(15).max(720).optional(),
    priceGHS: z.number().int().positive().max(100000).optional(),
    depositGHS: z.number().int().positive().max(100000).optional(),
    bufferMinutes: z.number().int().min(0).max(180).optional(),
    isActive: z.boolean().optional()
  })
  .refine(
    (data) =>
      data.depositGHS === undefined ||
      data.priceGHS === undefined ||
      data.depositGHS <= data.priceGHS,
    {
      message: "depositGHS cannot exceed priceGHS",
      path: ["depositGHS"]
    }
  );

export const availabilityRuleSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: z.string().regex(hhmmRegex, "startTime must be HH:mm"),
    endTime: z.string().regex(hhmmRegex, "endTime must be HH:mm")
  })
  .refine((data) => data.startTime < data.endTime, {
    message: "startTime must be before endTime",
    path: ["endTime"]
  });

export const updateAvailabilityRuleSchema = z
  .object({
    startTime: z.string().regex(hhmmRegex).optional(),
    endTime: z.string().regex(hhmmRegex).optional()
  })
  .refine(
    (data) =>
      data.startTime === undefined ||
      data.endTime === undefined ||
      data.startTime < data.endTime,
    {
      message: "startTime must be before endTime",
      path: ["endTime"]
    }
  );

export const availabilityExceptionSchema = z
  .object({
    date: z.string().regex(dateRegex, "date must be in YYYY-MM-DD format"),
    isBlocked: z.boolean().default(true),
    startTime: z.string().regex(hhmmRegex).nullable().optional(),
    endTime: z.string().regex(hhmmRegex).nullable().optional(),
    note: z.string().trim().max(500).nullable().optional()
  })
  .refine(
    (data) => {
      if (data.isBlocked) return true;
      if (data.startTime && data.endTime) {
        return data.startTime < data.endTime;
      }
      return !data.startTime && !data.endTime;
    },
    {
      message: "Non-blocked overrides require valid startTime < endTime (or both omitted).",
      path: ["endTime"]
    }
  );

export const updateAvailabilityExceptionSchema = z.object({
  isBlocked: z.boolean().optional(),
  startTime: z.string().regex(hhmmRegex).nullable().optional(),
  endTime: z.string().regex(hhmmRegex).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional()
});

export const adminBookingsQuerySchema = z.object({
  status: z.nativeEnum(BookingStatus).optional(),
  from: z.string().regex(dateRegex).optional(),
  to: z.string().regex(dateRegex).optional(),
  search: z.string().trim().max(120).optional()
});

export const adminPatchBookingSchema = z
  .object({
    action: z.enum(["CANCEL", "RESCHEDULE", "COMPLETE", "NO_SHOW"]),
    startAt: z.string().datetime({ offset: true }).optional()
  })
  .refine((data) => data.action !== "RESCHEDULE" || Boolean(data.startAt), {
    message: "startAt is required when action is RESCHEDULE",
    path: ["startAt"]
  });
