import { describe, expect, it } from "vitest";
import { computeAvailableSlots } from "@/lib/availability";

describe("computeAvailableSlots", () => {
  const date = "2027-03-10"; // Wednesday
  const now = new Date("2027-03-09T12:00:00.000Z");

  it("generates slots within weekly rule respecting duration and closing time", () => {
    const slots = computeAvailableSlots({
      date,
      timezone: "Africa/Accra",
      durationMinutes: 120,
      bufferMinutes: 30,
      slotStepMinutes: 60,
      rule: { startTime: "10:00", endTime: "20:00" },
      exception: null,
      existingBookings: [],
      now
    });

    // 10:00..18:00 start times (18:00 + 120m = 20:00)
    expect(slots.map((s) => s.localStart)).toEqual([
      "10:00",
      "11:00",
      "12:00",
      "13:00",
      "14:00",
      "15:00",
      "16:00",
      "17:00",
      "18:00"
    ]);
    expect(slots[0]).toEqual({
      startAt: "2027-03-10T10:00:00.000Z",
      endAt: "2027-03-10T12:00:00.000Z",
      localStart: "10:00",
      localEnd: "12:00"
    });
  });

  it("returns no slots when day has a blocked exception", () => {
    const slots = computeAvailableSlots({
      date,
      timezone: "Africa/Accra",
      durationMinutes: 60,
      bufferMinutes: 15,
      rule: { startTime: "10:00", endTime: "20:00" },
      exception: { isBlocked: true, startTime: null, endTime: null },
      existingBookings: [],
      now
    });

    expect(slots).toEqual([]);
  });

  it("uses overridden hours when exception is non-blocked with custom start/end", () => {
    const slots = computeAvailableSlots({
      date,
      timezone: "Africa/Accra",
      durationMinutes: 60,
      bufferMinutes: 15,
      slotStepMinutes: 60,
      rule: { startTime: "10:00", endTime: "20:00" },
      exception: { isBlocked: false, startTime: "14:00", endTime: "17:00" },
      existingBookings: [],
      now
    });

    expect(slots.map((s) => s.localStart)).toEqual(["14:00", "15:00", "16:00"]);
  });

  it("blocks existing booking + buffer and rejects new slots whose buffer overlaps existing booking", () => {
    // Existing booking: 12:00 - 14:00 with 30m buffer => blockedEndAt = 14:30
    const existingBookings = [
      {
        startAt: new Date("2027-03-10T12:00:00.000Z"),
        blockedEndAt: new Date("2027-03-10T14:30:00.000Z")
      }
    ];

    // New booking: 60m duration + 30m buffer (total 90m footprint)
    // 10:00 -> [10:00, 11:30) OK
    // 10:30 -> [10:30, 12:00) OK (touches 12:00, half-open intervals do not overlap)
    // 11:00 -> [11:00, 12:30) OVERLAPS 12:00
    // 11:30 .. 14:00 -> OVERLAPS [12:00, 14:30)
    // 14:30 -> [14:30, 16:00) OK
    const slots = computeAvailableSlots({
      date,
      timezone: "Africa/Accra",
      durationMinutes: 60,
      bufferMinutes: 30,
      slotStepMinutes: 30,
      rule: { startTime: "10:00", endTime: "16:00" },
      exception: null,
      existingBookings,
      now
    });

    expect(slots.map((s) => s.localStart)).toEqual([
      "10:00",
      "10:30",
      "14:30",
      "15:00"
    ]);
  });

  it("filters out past slots and converts non-UTC studio timezones properly", () => {
    const slots = computeAvailableSlots({
      date,
      timezone: "America/New_York", // EDT/EST: March 10 2027 is EDT (UTC-4, DST starts March 14) -> EST UTC-5
      durationMinutes: 60,
      bufferMinutes: 0,
      slotStepMinutes: 60,
      rule: { startTime: "10:00", endTime: "13:00" },
      exception: null,
      existingBookings: [],
      // 15:30Z = 10:30 EST, so 10:00 EST (15:00Z) is in the past
      now: new Date("2027-03-10T15:30:00.000Z")
    });

    expect(slots.map((s) => s.localStart)).toEqual(["11:00", "12:00"]);
    expect(slots[0].startAt).toBe("2027-03-10T16:00:00.000Z");
  });
});
