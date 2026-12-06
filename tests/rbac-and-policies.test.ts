import { BookingStatus, Role } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bookingConfirmationArtistTemplate } from "@/lib/email-templates";

const mockGetServerSession = vi.fn();
const mockRefundPaystack = vi.fn();
const mockSendVerificationEmail = vi.fn();
const mockSendCancelledEmails = vi.fn();

const mockTx = {
  user: {
    create: vi.fn()
  },
  booking: {
    updateMany: vi.fn()
  }
};

const mockPrisma = {
  user: {
    findUnique: vi.fn()
  },
  authToken: {
    create: vi.fn()
  },
  sessionType: {
    findMany: vi.fn(),
    create: vi.fn()
  },
  booking: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn()
  },
  $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx))
};

vi.mock("next-auth", () => ({
  default: vi.fn(),
  getServerSession: mockGetServerSession
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/paystack", () => ({
  initializePaystackTransaction: vi.fn(),
  refundPaystackTransaction: mockRefundPaystack,
  verifyPaystackWebhookSignature: vi.fn()
}));
vi.mock("@/lib/email", () => ({
  sendVerificationEmail: mockSendVerificationEmail,
  sendPasswordResetEmail: vi.fn(),
  sendBookingConfirmedEmails: vi.fn(),
  sendBookingReminderEmail: vi.fn(),
  sendBookingCancelledEmails: mockSendCancelledEmails,
  sendBookingRescheduledEmail: vi.fn()
}));
vi.mock("@/lib/google-calendar", () => ({
  createCalendarEvent: vi.fn(),
  updateCalendarEvent: vi.fn(),
  deleteCalendarEvent: vi.fn()
}));

describe("Role-based access control, guest linking, cancellation policy, cron & branding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "test-cron-secret";
    process.env.CANCELLATION_FREE_HOURS = "48";
  });

  it("blocks unauthenticated and ARTIST users from /api/admin/session-types", async () => {
    const { GET, POST } = await import("@/app/api/admin/session-types/route");

    mockGetServerSession.mockResolvedValueOnce(null);
    const unauthRes = await GET();
    expect(unauthRes.status).toBe(401);

    mockGetServerSession.mockResolvedValueOnce({
      user: { id: "u_artist", name: "Artist", email: "a@x.com", role: Role.ARTIST }
    });
    const artistRes = await POST(
      new Request("http://localhost:3000/api/admin/session-types", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({})
      })
    );
    expect(artistRes.status).toBe(403);

    mockGetServerSession.mockResolvedValueOnce({
      user: { id: "u_admin", name: "Dr. Crack", email: "drcrack@yodr.studio", role: Role.ADMIN }
    });
    mockPrisma.sessionType.findMany.mockResolvedValueOnce([]);
    const adminRes = await GET();
    expect(adminRes.status).toBe(200);
  });

  it("restricts /api/me/bookings to authenticated user's own bookings", async () => {
    const { GET } = await import("@/app/api/me/bookings/route");

    mockGetServerSession.mockResolvedValueOnce(null);
    const unauthRes = await GET();
    expect(unauthRes.status).toBe(401);

    mockGetServerSession.mockResolvedValueOnce({
      user: { id: "artist_1", name: "Artist 1", email: "a1@x.com", role: Role.ARTIST }
    });
    mockPrisma.booking.findMany.mockResolvedValueOnce([]);
    const okRes = await GET();
    expect(okRes.status).toBe(200);
    expect(mockPrisma.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "artist_1" }
      })
    );
  });

  it("prevents an artist from cancelling another artist's booking", async () => {
    const { POST } = await import("@/app/api/me/bookings/[id]/cancel/route");
    mockGetServerSession.mockResolvedValueOnce({
      user: { id: "artist_2", name: "Artist 2", email: "a2@x.com", role: Role.ARTIST }
    });
    mockPrisma.booking.findUnique.mockResolvedValueOnce({
      id: "bk_other",
      userId: "artist_1",
      status: BookingStatus.CONFIRMED,
      startAt: new Date(Date.now() + 72 * 3600_000),
      sessionType: { name: "Recording" }
    });

    const res = await POST(new Request("http://localhost:3000/api/me/bookings/bk_other/cancel", { method: "POST" }), {
      params: { id: "bk_other" }
    });
    expect(res.status).toBe(403);
    expect(mockRefundPaystack).not.toHaveBeenCalled();
  });

  it("issues full deposit refund when cancelled > 48h before start, and zero refund within 48h", async () => {
    const { cancelArtistBooking } = await import("@/lib/bookings");
    const now = new Date("2027-03-01T12:00:00.000Z");

    // > 48 hours before start (72h) => full refund
    mockPrisma.booking.findUnique.mockResolvedValueOnce({
      id: "bk_early",
      userId: "artist_1",
      status: BookingStatus.CONFIRMED,
      depositPaid: 200,
      paymentReference: "YODR-EARLY",
      artistName: "Artist",
      artistEmail: "a@x.com",
      startAt: new Date("2027-03-04T12:00:00.000Z"),
      googleCalendarEventId: null,
      sessionType: { name: "Recording" }
    });
    mockRefundPaystack.mockResolvedValueOnce({ refunded: true });
    mockPrisma.booking.update.mockResolvedValueOnce({
      id: "bk_early",
      status: BookingStatus.CANCELLED
    });

    const earlyRes = await cancelArtistBooking("bk_early", "artist_1", now);
    expect(earlyRes.refundAmountGHS).toBe(200);
    expect(mockRefundPaystack).toHaveBeenCalledWith("YODR-EARLY", 200);

    // <= 48 hours before start (24h) => no refund
    mockPrisma.booking.findUnique.mockResolvedValueOnce({
      id: "bk_late",
      userId: "artist_1",
      status: BookingStatus.CONFIRMED,
      depositPaid: 200,
      paymentReference: "YODR-LATE",
      artistName: "Artist",
      artistEmail: "a@x.com",
      startAt: new Date("2027-03-02T12:00:00.000Z"),
      googleCalendarEventId: null,
      sessionType: { name: "Recording" }
    });
    mockPrisma.booking.update.mockResolvedValueOnce({
      id: "bk_late",
      status: BookingStatus.CANCELLED
    });

    const lateRes = await cancelArtistBooking("bk_late", "artist_1", now);
    expect(lateRes.refundAmountGHS).toBe(0);
    expect(mockRefundPaystack).toHaveBeenCalledTimes(1);
  });

  it("links guest bookings automatically when that email signs up", async () => {
    const { POST } = await import("@/app/api/auth/signup/route");
    mockPrisma.user.findUnique.mockResolvedValueOnce(null);
    mockTx.user.create.mockResolvedValueOnce({
      id: "new_artist_id",
      name: "Guest Artist",
      email: "guest@yodr.test",
      phone: "+233240000001",
      role: Role.ARTIST,
      emailVerifiedAt: null,
      createdAt: new Date()
    });
    mockTx.booking.updateMany.mockResolvedValueOnce({ count: 2 });
    mockPrisma.authToken.create.mockResolvedValueOnce({});

    const res = await POST(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Guest Artist",
          email: "Guest@yodr.test",
          password: "StrongPassword123!"
        })
      })
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.linkedBookingsCount).toBe(2);
    expect(mockTx.booking.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: null,
          artistEmail: { equals: "guest@yodr.test", mode: "insensitive" }
        },
        data: { userId: "new_artist_id" }
      })
    );
    expect(mockSendVerificationEmail).toHaveBeenCalledTimes(1);
  });

  it("protects cron endpoints with CRON_SECRET", async () => {
    const { POST: expirePost } = await import("@/app/api/cron/expire-bookings/route");
    const unauth = await expirePost(
      new Request("http://localhost:3000/api/cron/expire-bookings", { method: "POST" })
    );
    expect(unauth.status).toBe(401);

    mockPrisma.booking.updateMany.mockResolvedValueOnce({ count: 3 });
    const authed = await expirePost(
      new Request("http://localhost:3000/api/cron/expire-bookings", {
        method: "POST",
        headers: { authorization: "Bearer test-cron-secret" }
      })
    );
    expect(authed.status).toBe(200);
    const json = await authed.json();
    expect(json.expiredCount).toBe(3);
  });

  it("renders yo Dr. branded email template with dark card, lime accents, and logo", () => {
    const html = bookingConfirmationArtistTemplate({
      artistName: "Sarkodie",
      sessionName: "Recording",
      formattedTime: "Wed, 10 Mar 2027 • 12:00",
      durationMinutes: 120,
      depositGHS: 200,
      totalPriceGHS: 600,
      reference: "YODR-12345",
      statusUrl: "http://localhost:3000/bookings/confirmation?reference=YODR-12345"
    });

    expect(html).toContain("yo Dr.");
    expect(html).toContain("#c6ff3d");
    expect(html).toContain("#111111");
    expect(html).toContain("/assets/logo/logo-on-black.png");
  });
});
