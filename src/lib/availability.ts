import { BookingStatus } from "@prisma/client";
import { DateTime } from "luxon";
import { AppError } from "./api-response";
import { getEnv } from "./env";
import { prisma } from "./prisma";
import {
  getStudioDayInfo,
  getStudioTimeHHmm,
  getStudioTimezone,
  parseStudioDateTimeToUtc
} from "./timezone";

export interface TimeInterval {
  startAt: Date;
  blockedEndAt: Date;
}

export interface AvailabilitySlot {
  startAt: string;
  endAt: string;
  localStart: string;
  localEnd: string;
}

export interface ComputeSlotsInput {
  date: string; // YYYY-MM-DD
  timezone: string;
  durationMinutes: number;
  bufferMinutes: number;
  slotStepMinutes?: number;
  rule: { startTime: string; endTime: string } | null;
  exception: {
    isBlocked: boolean;
    startTime: string | null;
    endTime: string | null;
  } | null;
  existingBookings: TimeInterval[];
  now?: Date;
}

export function intervalsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date
): boolean {
  return aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();
}

export function computeAvailableSlots(input: ComputeSlotsInput): AvailabilitySlot[] {
  const {
    date,
    timezone,
    durationMinutes,
    bufferMinutes,
    slotStepMinutes = 30,
    rule,
    exception,
    existingBookings,
    now = new Date()
  } = input;

  let windowStartStr: string | null = null;
  let windowEndStr: string | null = null;

  if (exception) {
    if (exception.isBlocked) {
      return [];
    }
    if (exception.startTime && exception.endTime) {
      windowStartStr = exception.startTime;
      windowEndStr = exception.endTime;
    } else if (rule) {
      windowStartStr = rule.startTime;
      windowEndStr = rule.endTime;
    }
  } else if (rule) {
    windowStartStr = rule.startTime;
    windowEndStr = rule.endTime;
  }

  if (!windowStartStr || !windowEndStr) {
    return [];
  }

  const windowStartUtc = parseStudioDateTimeToUtc(date, windowStartStr, timezone);
  const windowEndUtc = parseStudioDateTimeToUtc(date, windowEndStr, timezone);

  if (windowEndUtc.getTime() <= windowStartUtc.getTime()) {
    return [];
  }

  const slots: AvailabilitySlot[] = [];
  let cursor = DateTime.fromJSDate(windowStartUtc, { zone: "utc" });
  const endLimit = DateTime.fromJSDate(windowEndUtc, { zone: "utc" });

  while (cursor.plus({ minutes: durationMinutes }) <= endLimit) {
    const slotStart = cursor.toJSDate();
    const slotEnd = cursor.plus({ minutes: durationMinutes }).toJSDate();
    const slotBlockedEnd = cursor
      .plus({ minutes: durationMinutes + bufferMinutes })
      .toJSDate();

    const isInFuture = slotStart.getTime() > now.getTime();
    const hasConflict = existingBookings.some((booking) =>
      intervalsOverlap(slotStart, slotBlockedEnd, booking.startAt, booking.blockedEndAt)
    );

    if (isInFuture && !hasConflict) {
      slots.push({
        startAt: slotStart.toISOString(),
        endAt: slotEnd.toISOString(),
        localStart: getStudioTimeHHmm(slotStart, timezone),
        localEnd: getStudioTimeHHmm(slotEnd, timezone)
      });
    }

    cursor = cursor.plus({ minutes: slotStepMinutes });
  }

  return slots;
}

export async function getAvailableSlotsForDate(
  sessionTypeId: string,
  date: string,
  now = new Date()
) {
  const env = getEnv();
  const timezone = getStudioTimezone();

  const sessionType = await prisma.sessionType.findUnique({
    where: { id: sessionTypeId }
  });

  if (!sessionType || !sessionType.isActive) {
    throw new AppError(404, "SESSION_TYPE_NOT_FOUND", "Active session type not found.");
  }

  const { dayOfWeek, startUtc, endUtc, utcDateOnly } = getStudioDayInfo(date, timezone);

  // Also expand query window slightly by bufferMinutes so bookings overlapping from adjacent days/edges are caught
  const queryStart = new Date(startUtc.getTime() - 12 * 60 * 60 * 1000);
  const queryEnd = new Date(endUtc.getTime() + 12 * 60 * 60 * 1000);

  const [rule, exception, bookings] = await Promise.all([
    prisma.availabilityRule.findUnique({ where: { dayOfWeek } }),
    prisma.availabilityException.findUnique({ where: { date: utcDateOnly } }),
    prisma.booking.findMany({
      where: {
        OR: [
          { status: BookingStatus.CONFIRMED },
          {
            status: BookingStatus.PENDING_PAYMENT,
            expiresAt: { gt: now }
          }
        ],
        startAt: { lt: queryEnd },
        blockedEndAt: { gt: queryStart }
      },
      select: {
        startAt: true,
        blockedEndAt: true
      }
    })
  ]);

  const slots = computeAvailableSlots({
    date,
    timezone,
    durationMinutes: sessionType.durationMinutes,
    bufferMinutes: sessionType.bufferMinutes,
    slotStepMinutes: env.SLOT_STEP_MINUTES,
    rule: rule ? { startTime: rule.startTime, endTime: rule.endTime } : null,
    exception: exception
      ? {
          isBlocked: exception.isBlocked,
          startTime: exception.startTime,
          endTime: exception.endTime
        }
      : null,
    existingBookings: bookings,
    now
  });

  return {
    date,
    timezone,
    sessionType: {
      id: sessionType.id,
      name: sessionType.name,
      slug: sessionType.slug,
      durationMinutes: sessionType.durationMinutes,
      priceGHS: sessionType.priceGHS,
      depositGHS: sessionType.depositGHS,
      bufferMinutes: sessionType.bufferMinutes
    },
    slots
  };
}

/**
 * Verifies that a requested UTC startAt falls within studio availability rules/exceptions
 * for that date and does not overrun studio closing time.
 */
export async function assertSlotWithinStudioSchedule(
  startAt: Date,
  durationMinutes: number,
  timezone = getStudioTimezone()
) {
  const dateStr = DateTime.fromJSDate(startAt, { zone: "utc" })
    .setZone(timezone)
    .toFormat("yyyy-MM-dd");

  const { dayOfWeek, utcDateOnly } = getStudioDayInfo(dateStr, timezone);
  const [rule, exception] = await Promise.all([
    prisma.availabilityRule.findUnique({ where: { dayOfWeek } }),
    prisma.availabilityException.findUnique({ where: { date: utcDateOnly } })
  ]);

  let windowStartStr: string | null = null;
  let windowEndStr: string | null = null;

  if (exception) {
    if (exception.isBlocked) {
      throw new AppError(
        409,
        "STUDIO_CLOSED",
        "The studio is closed on the selected date."
      );
    }
    if (exception.startTime && exception.endTime) {
      windowStartStr = exception.startTime;
      windowEndStr = exception.endTime;
    } else if (rule) {
      windowStartStr = rule.startTime;
      windowEndStr = rule.endTime;
    }
  } else if (rule) {
    windowStartStr = rule.startTime;
    windowEndStr = rule.endTime;
  }

  if (!windowStartStr || !windowEndStr) {
    throw new AppError(
      409,
      "STUDIO_CLOSED",
      "The studio is not open on the selected day."
    );
  }

  const windowStartUtc = parseStudioDateTimeToUtc(dateStr, windowStartStr, timezone);
  const windowEndUtc = parseStudioDateTimeToUtc(dateStr, windowEndStr, timezone);
  const endAt = new Date(startAt.getTime() + durationMinutes * 60_000);

  if (
    startAt.getTime() < windowStartUtc.getTime() ||
    endAt.getTime() > windowEndUtc.getTime()
  ) {
    throw new AppError(
      409,
      "OUTSIDE_STUDIO_HOURS",
      "Selected session time falls outside studio operating hours."
    );
  }
}
