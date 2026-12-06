import { DateTime } from "luxon";
import { getEnv } from "./env";

export function getStudioTimezone(): string {
  return getEnv().STUDIO_TIMEZONE || "Africa/Accra";
}

export function parseStudioDateTimeToUtc(
  dateStr: string,
  timeStr: string,
  timezone = getStudioTimezone()
): Date {
  const dt = DateTime.fromISO(`${dateStr}T${timeStr}`, { zone: timezone });
  if (!dt.isValid) {
    throw new Error(`Invalid date/time "${dateStr} ${timeStr}" for timezone "${timezone}".`);
  }
  return dt.toUTC().toJSDate();
}

export function getStudioDayInfo(dateStr: string, timezone = getStudioTimezone()) {
  const startOfDay = DateTime.fromISO(dateStr, { zone: timezone }).startOf("day");
  if (!startOfDay.isValid) {
    throw new Error(`Invalid date "${dateStr}" for timezone "${timezone}".`);
  }
  const endOfDay = startOfDay.plus({ days: 1 });
  // Luxon weekday: 1 (Mon) .. 7 (Sun). Convert to 0 (Sun) .. 6 (Sat).
  const dayOfWeek = startOfDay.weekday % 7;

  return {
    dayOfWeek,
    startUtc: startOfDay.toUTC().toJSDate(),
    endUtc: endOfDay.toUTC().toJSDate(),
    utcDateOnly: new Date(`${dateStr}T00:00:00.000Z`)
  };
}

export function formatUtcInStudioTimezone(
  utcDate: Date,
  format = "ccc, dd LLL yyyy • HH:mm",
  timezone = getStudioTimezone()
): string {
  return DateTime.fromJSDate(utcDate, { zone: "utc" }).setZone(timezone).toFormat(format);
}

export function getStudioTimeHHmm(utcDate: Date, timezone = getStudioTimezone()): string {
  return DateTime.fromJSDate(utcDate, { zone: "utc" }).setZone(timezone).toFormat("HH:mm");
}

export function getStudioDateYYYYMMDD(utcDate: Date, timezone = getStudioTimezone()): string {
  return DateTime.fromJSDate(utcDate, { zone: "utc" }).setZone(timezone).toFormat("yyyy-MM-dd");
}

export function toUtcDateOnly(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function formatUtcDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}
