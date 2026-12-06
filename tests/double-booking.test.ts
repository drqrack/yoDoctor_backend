import { BookingStatus } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError, handleApiError } from "@/lib/api-response";

const mockTx = {
  $executeRaw: vi.fn(),
  booking: {
    updateMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn()
  }
};

const mockPrisma = {
  sessionType: {
    findUnique: vi.fn()
  },
  availabilityRule: {
    findUnique: vi.fn()
  },
  availabilityException: {
    findUnique: vi.fn()
  },
  booking: {
    update: vi.fn()
  },
  $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx))
};

const mockInitPaystack = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/paystack", () => ({
  initializePaystackTransaction: mockInitPaystack,
  refundPaystackTransaction: vi.fn(),
  verifyPaystackWebhookSignature: vi.fn()
}));
vi.mock("@/lib/email", () => ({
  sendBookingConfirmedEmails: vi.fn(),
  sendBookingCancelledEmails: vi.fn(),
  sendBookingRescheduledEmail: vi.fn()
}));
vi.mock("@/lib/google-calendar", () => ({
  createCalendarEvent: vi.fn(),
  updateCalendarEvent: vi.fn(),
  deleteCalendarEvent: vi.fn()
}));

describe("Double-booking prevention & server-side pricing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.sessionType.findUnique.mockResolvedValue({
      id: "st_recording",
      name: "Recording",
      slug: "recording",
      description: "Recording session",
      durationMinutes: 120,
      priceGHS: 600,
      depositGHS: 200,
      bufferMinutes: 30,
      isActive: true
    });
    mockPrisma.availabilityRule.findUnique.mockResolvedValue({
      dayOfWeek: 3,
      startTime: "10:00",
      endTime: "20:00"
    });
    mockPrisma.availabilityException.findUnique.mockResolvedValue(null);
    mockTx.$executeRaw.mockResolvedValue(1);
    mockTx.booking.updateMany.mockResolvedValue({ count: 0 });
  });

  it("rejects an overlapping booking inside the transaction with 409 SLOT_UNAVAILABLE", async () => {
    const { createPendingBooking } = await import("@/lib/bookings");
    mockTx.booking.findFirst.mockResolvedValue({ id: "existing_booking_1" });

    await expect(
      createPendingBooking(
        {
          sessionTypeId: "st_recording",
          startAt: new Date("2027-03-10T12:00:00.000Z"),
          artistName: "Kofi",
          artistEmail: "kofi@example.com",
          artistPhone: "+233240000000"
        },
        new Date("2027-03-09T10:00:00.000Z")
      )
    ).rejects.toMatchObject({
      status: 409,
      code: "SLOT_UNAVAILABLE"
    });

    expect(mockTx.booking.create).not.toHaveBeenCalled();
    expect(mockInitPaystack).not.toHaveBeenCalled();
  });

  it("maps PostgreSQL GiST exclusion constraint violation (23P01) to 409 SLOT_UNAVAILABLE", async () => {
    const { createPendingBooking } = await import("@/lib/bookings");
    mockTx.booking.findFirst.mockResolvedValue(null);
    mockTx.booking.create.mockRejectedValue(
      new Error(
        'Raw query failed. Code: `23P01`. Message: `conflicting key value violates exclusion constraint "Booking_no_overlap_excl"`'
      )
    );

    let caught: unknown;
    try {
      await createPendingBooking(
        {
          sessionTypeId: "st_recording",
          startAt: new Date("2027-03-10T12:00:00.000Z"),
          artistName: "Ama",
          artistEmail: "ama@example.com",
          artistPhone: "+233241111111"
        },
        new Date("2027-03-09T10:00:00.000Z")
      );
    } catch (err) {
      caught = err;
    }

    const response = handleApiError(caught);
    expect(response.status).toBe(409);
    const json = await response.json();
    expect(json.error.code).toBe("SLOT_UNAVAILABLE");
  });

  it("releases overlapping expired PENDING_PAYMENT holds and uses DB depositGHS for Paystack", async () => {
    const { createPendingBooking } = await import("@/lib/bookings");
    const now = new Date("2027-03-09T10:00:00.000Z");
    const startAt = new Date("2027-03-10T12:00:00.000Z");

    mockTx.booking.findFirst.mockResolvedValue(null);
    mockTx.booking.create.mockResolvedValue({
      id: "bk_1",
      paymentReference: "YODR-ABC123",
      status: BookingStatus.PENDING_PAYMENT,
      startAt,
      endAt: new Date("2027-03-10T14:00:00.000Z"),
      blockedEndAt: new Date("2027-03-10T14:30:00.000Z"),
      expiresAt: new Date(now.getTime() + 15 * 60_000)
    });
    mockInitPaystack.mockResolvedValue({
      authorizationUrl: "https://checkout.paystack.com/xyz",
      accessCode: "acc_xyz",
      reference: "YODR-ABC123"
    });
    mockPrisma.booking.update.mockResolvedValue({
      id: "bk_1",
      paymentReference: "YODR-ABC123",
      status: BookingStatus.PENDING_PAYMENT,
      startAt,
      endAt: new Date("2027-03-10T14:00:00.000Z"),
      expiresAt: new Date(now.getTime() + 15 * 60_000)
    });

    const result = await createPendingBooking(
      {
        sessionTypeId: "st_recording",
        startAt,
        artistName: "Kwame",
        artistEmail: "kwame@example.com",
        artistPhone: "+233242222222"
      },
      now
    );

    // Expired hold cleanup ran inside transaction before checking conflicts
    expect(mockTx.booking.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: BookingStatus.PENDING_PAYMENT,
          expiresAt: { lte: now }
        }),
        data: expect.objectContaining({
          status: BookingStatus.CANCELLED
        })
      })
    );

    // Deposit amount comes strictly from DB SessionType (200 GHS)
    expect(mockInitPaystack).toHaveBeenCalledWith(
      expect.objectContaining({
        amountGHS: 200
      })
    );
    expect(result.authorizationUrl).toBe("https://checkout.paystack.com/xyz");
    expect(result.booking.depositGHS).toBe(200);
  });

  it("cancels newly created hold if Paystack initialization fails", async () => {
    const { createPendingBooking } = await import("@/lib/bookings");
    const now = new Date("2027-03-09T10:00:00.000Z");

    mockTx.booking.findFirst.mockResolvedValue(null);
    mockTx.booking.create.mockResolvedValue({
      id: "bk_fail",
      paymentReference: "YODR-FAIL",
      status: BookingStatus.PENDING_PAYMENT,
      startAt: new Date("2027-03-10T12:00:00.000Z"),
      endAt: new Date("2027-03-10T14:00:00.000Z"),
      blockedEndAt: new Date("2027-03-10T14:30:00.000Z"),
      expiresAt: new Date(now.getTime() + 15 * 60_000)
    });
    mockInitPaystack.mockRejectedValue(
      new AppError(502, "PAYSTACK_INIT_FAILED", "Paystack down")
    );
    mockPrisma.booking.update.mockResolvedValue({});

    await expect(
      createPendingBooking(
        {
          sessionTypeId: "st_recording",
          startAt: new Date("2027-03-10T12:00:00.000Z"),
          artistName: "Kwame",
          artistEmail: "kwame@example.com",
          artistPhone: "+233242222222"
        },
        now
      )
    ).rejects.toMatchObject({ code: "PAYSTACK_INIT_FAILED" });

    expect(mockPrisma.booking.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "bk_fail" },
        data: expect.objectContaining({ status: BookingStatus.CANCELLED })
      })
    );
  });
});
