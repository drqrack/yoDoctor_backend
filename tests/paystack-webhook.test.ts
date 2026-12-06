import crypto from "node:crypto";
import { BookingStatus } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  initializePaystackTransaction,
  refundPaystackTransaction,
  verifyPaystackWebhookSignature
} from "@/lib/paystack";

const mockPrisma = {
  booking: {
    findUnique: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn()
  }
};

const mockSendConfirmedEmails = vi.fn();
const mockCreateCalendarEvent = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/email", () => ({
  sendBookingConfirmedEmails: mockSendConfirmedEmails,
  sendBookingCancelledEmails: vi.fn(),
  sendBookingRescheduledEmail: vi.fn()
}));
vi.mock("@/lib/google-calendar", () => ({
  createCalendarEvent: mockCreateCalendarEvent,
  updateCalendarEvent: vi.fn(),
  deleteCalendarEvent: vi.fn()
}));

describe("Paystack webhook verification and idempotency", () => {
  const secret = "sk_test_super_secret";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PAYSTACK_SECRET_KEY = secret;
    process.env.PAYSTACK_DEMO_MODE = "false";
    process.env.APP_URL = "http://localhost:3000";
  });

  it("verifies HMAC-SHA512 x-paystack-signature correctly", () => {
    const body = JSON.stringify({ event: "charge.success", data: { reference: "YODR-123" } });
    const validSig = crypto.createHmac("sha512", secret).update(body).digest("hex");

    expect(verifyPaystackWebhookSignature(body, validSig, secret)).toBe(true);
    expect(verifyPaystackWebhookSignature(body, "deadbeef", secret)).toBe(false);
    expect(verifyPaystackWebhookSignature(body, null, secret)).toBe(false);
  });

  it("returns 401 from POST /api/webhooks/paystack when signature is invalid", async () => {
    const { POST } = await import("@/app/api/webhooks/paystack/route");
    const req = new Request("http://localhost:3000/api/webhooks/paystack", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-paystack-signature": "invalid-signature"
      },
      body: JSON.stringify({ event: "charge.success" })
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error.code).toBe("INVALID_WEBHOOK_SIGNATURE");
  });

  it("confirms booking once and treats duplicate webhook deliveries idempotently", async () => {
    const { processPaystackWebhook } = await import("@/lib/bookings");
    const baseBooking = {
      id: "bk_1",
      paymentReference: "YODR-REF1",
      status: BookingStatus.PENDING_PAYMENT,
      artistName: "Sark",
      artistEmail: "sark@example.com",
      artistPhone: "+233200000000",
      projectNotes: "Vocal tracking",
      startAt: new Date("2027-03-10T12:00:00.000Z"),
      endAt: new Date("2027-03-10T14:00:00.000Z"),
      sessionType: {
        id: "st_1",
        name: "Recording",
        durationMinutes: 120,
        priceGHS: 600,
        depositGHS: 200
      }
    };

    // First delivery: PENDING_PAYMENT -> CONFIRMED
    mockPrisma.booking.findUnique.mockResolvedValueOnce(baseBooking);
    mockPrisma.booking.updateMany.mockResolvedValueOnce({ count: 1 });
    mockCreateCalendarEvent.mockResolvedValueOnce("gcal_evt_1");
    mockPrisma.booking.update.mockResolvedValueOnce({ ...baseBooking, googleCalendarEventId: "gcal_evt_1" });

    const payload = {
      event: "charge.success",
      data: {
        reference: "YODR-REF1",
        amount: 20000, // 200 GHS in pesewas
        currency: "GHS"
      }
    };

    const firstResult = await processPaystackWebhook(payload);
    expect(firstResult).toMatchObject({
      handled: true,
      idempotent: false,
      bookingId: "bk_1",
      googleCalendarEventId: "gcal_evt_1"
    });
    expect(mockSendConfirmedEmails).toHaveBeenCalledTimes(1);
    expect(mockCreateCalendarEvent).toHaveBeenCalledTimes(1);

    // Second delivery: already CONFIRMED -> idempotent no-op
    mockPrisma.booking.findUnique.mockResolvedValueOnce({
      ...baseBooking,
      status: BookingStatus.CONFIRMED,
      depositPaid: 200
    });

    const secondResult = await processPaystackWebhook(payload);
    expect(secondResult).toMatchObject({
      handled: true,
      idempotent: true,
      bookingId: "bk_1"
    });
    expect(mockPrisma.booking.updateMany).toHaveBeenCalledTimes(1);
    expect(mockSendConfirmedEmails).toHaveBeenCalledTimes(1);
    expect(mockCreateCalendarEvent).toHaveBeenCalledTimes(1);
  });

  it("rejects webhook when paid amount or currency does not match DB deposit", async () => {
    const { processPaystackWebhook } = await import("@/lib/bookings");
    mockPrisma.booking.findUnique.mockResolvedValueOnce({
      id: "bk_2",
      paymentReference: "YODR-REF2",
      status: BookingStatus.PENDING_PAYMENT,
      sessionType: {
        depositGHS: 200
      }
    });

    await expect(
      processPaystackWebhook({
        event: "charge.success",
        data: {
          reference: "YODR-REF2",
          amount: 1000, // underpaid
          currency: "GHS"
        }
      })
    ).rejects.toMatchObject({
      status: 400,
      code: "PAYMENT_VERIFICATION_MISMATCH"
    });
  });

  it("supports demo checkout initialization, refund, and completion only when PAYSTACK_DEMO_MODE=true", async () => {
    process.env.PAYSTACK_DEMO_MODE = "true";
    delete process.env.PAYSTACK_SECRET_KEY;

    const init = await initializePaystackTransaction({
      email: "artist@example.com",
      amountGHS: 200,
      reference: "YODR-DEMO1"
    });
    expect(init.authorizationUrl).toBe(
      "http://localhost:3000/demo-checkout?reference=YODR-DEMO1"
    );

    const refund = await refundPaystackTransaction("YODR-DEMO1", 200);
    expect(refund.refunded).toBe(true);

    const { POST: demoComplete } = await import("@/app/api/demo/paystack/complete/route");

    mockPrisma.booking.findUnique.mockResolvedValue({
      id: "bk_demo",
      paymentReference: "YODR-DEMO1",
      status: BookingStatus.PENDING_PAYMENT,
      artistName: "Demo Artist",
      artistEmail: "artist@example.com",
      artistPhone: "+233200000000",
      projectNotes: null,
      startAt: new Date("2027-03-10T12:00:00.000Z"),
      endAt: new Date("2027-03-10T14:00:00.000Z"),
      sessionType: {
        id: "st_1",
        name: "Recording",
        durationMinutes: 120,
        priceGHS: 600,
        depositGHS: 200
      }
    });
    mockPrisma.booking.updateMany.mockResolvedValueOnce({ count: 1 });
    mockCreateCalendarEvent.mockResolvedValueOnce(null);

    const okRes = await demoComplete(
      new Request("http://localhost:3000/api/demo/paystack/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reference: "YODR-DEMO1", outcome: "SUCCESS" })
      })
    );
    expect(okRes.status).toBe(200);
    expect(mockSendConfirmedEmails).toHaveBeenCalledTimes(1);

    process.env.PAYSTACK_DEMO_MODE = "false";
    const disabledRes = await demoComplete(
      new Request("http://localhost:3000/api/demo/paystack/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reference: "YODR-DEMO1", outcome: "SUCCESS" })
      })
    );
    expect(disabledRes.status).toBe(403);
  });
});
