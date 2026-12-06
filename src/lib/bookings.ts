import crypto from "node:crypto";
import { BookingStatus, Prisma } from "@prisma/client";
import { AppError } from "./api-response";
import { assertSlotWithinStudioSchedule } from "./availability";
import {
  sendBookingCancelledEmails,
  sendBookingConfirmedEmails,
  sendBookingRescheduledEmail
} from "./email";
import { getEnv } from "./env";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  updateCalendarEvent
} from "./google-calendar";
import { initializePaystackTransaction, refundPaystackTransaction } from "./paystack";
import { prisma } from "./prisma";

export interface CreateBookingInput {
  sessionTypeId: string;
  startAt: Date;
  artistName: string;
  artistEmail: string;
  artistPhone: string;
  projectNotes?: string;
  userId?: string | null;
}

export function generatePaymentReference(): string {
  return `YODR-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
}

export async function createPendingBooking(input: CreateBookingInput, now = new Date()) {
  const env = getEnv();

  if (input.startAt.getTime() <= now.getTime()) {
    throw new AppError(400, "PAST_SLOT", "Cannot book a session in the past.");
  }

  const sessionType = await prisma.sessionType.findUnique({
    where: { id: input.sessionTypeId }
  });

  if (!sessionType || !sessionType.isActive) {
    throw new AppError(404, "SESSION_TYPE_NOT_FOUND", "Active session type not found.");
  }

  await assertSlotWithinStudioSchedule(input.startAt, sessionType.durationMinutes);

  const endAt = new Date(input.startAt.getTime() + sessionType.durationMinutes * 60_000);
  const blockedEndAt = new Date(endAt.getTime() + sessionType.bufferMinutes * 60_000);
  const expiresAt = new Date(now.getTime() + env.BOOKING_HOLD_MINUTES * 60_000);
  const paymentReference = generatePaymentReference();
  const normalizedEmail = input.artistEmail.trim().toLowerCase();

  const booking = await prisma.$transaction(
    async (tx) => {
      // Acquire a transaction-scoped advisory lock to serialize overlapping slot checks
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('yodr_booking_slot_lock'))`;

      // Release any expired PENDING_PAYMENT holds that overlap before checking or inserting
      await tx.booking.updateMany({
        where: {
          status: BookingStatus.PENDING_PAYMENT,
          expiresAt: { lte: now },
          startAt: { lt: blockedEndAt },
          blockedEndAt: { gt: input.startAt }
        },
        data: {
          status: BookingStatus.CANCELLED,
          cancelledAt: now
        }
      });

      const conflict = await tx.booking.findFirst({
        where: {
          OR: [
            { status: BookingStatus.CONFIRMED },
            {
              status: BookingStatus.PENDING_PAYMENT,
              expiresAt: { gt: now }
            }
          ],
          startAt: { lt: blockedEndAt },
          blockedEndAt: { gt: input.startAt }
        },
        select: { id: true }
      });

      if (conflict) {
        throw new AppError(
          409,
          "SLOT_UNAVAILABLE",
          "The selected studio slot is no longer available."
        );
      }

      return tx.booking.create({
        data: {
          userId: input.userId ?? null,
          sessionTypeId: sessionType.id,
          artistName: input.artistName.trim(),
          artistEmail: normalizedEmail,
          artistPhone: input.artistPhone.trim(),
          projectNotes: input.projectNotes?.trim() || null,
          startAt: input.startAt,
          endAt,
          blockedEndAt,
          status: BookingStatus.PENDING_PAYMENT,
          paymentReference,
          depositPaid: 0,
          expiresAt
        }
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  try {
    const paystack = await initializePaystackTransaction({
      email: normalizedEmail,
      amountGHS: sessionType.depositGHS,
      reference: paymentReference,
      metadata: {
        bookingId: booking.id,
        sessionTypeId: sessionType.id,
        sessionName: sessionType.name,
        artistName: booking.artistName
      }
    });

    const updated = await prisma.booking.update({
      where: { id: booking.id },
      data: {
        paystackAccessCode: paystack.accessCode,
        paystackAuthorizationUrl: paystack.authorizationUrl
      }
    });

    return {
      booking: {
        id: updated.id,
        reference: updated.paymentReference,
        status: updated.status,
        startAt: updated.startAt.toISOString(),
        endAt: updated.endAt.toISOString(),
        expiresAt: updated.expiresAt?.toISOString() ?? null,
        depositGHS: sessionType.depositGHS,
        priceGHS: sessionType.priceGHS,
        sessionType: {
          id: sessionType.id,
          name: sessionType.name,
          slug: sessionType.slug,
          durationMinutes: sessionType.durationMinutes
        }
      },
      authorizationUrl: paystack.authorizationUrl,
      accessCode: paystack.accessCode
    };
  } catch (error) {
    // Release the hold immediately if Paystack initialization fails
    await prisma.booking
      .update({
        where: { id: booking.id },
        data: { status: BookingStatus.CANCELLED, cancelledAt: new Date() }
      })
      .catch(() => undefined);
    throw error;
  }
}

export interface PaystackWebhookPayload {
  event: string;
  data?: {
    reference?: string;
    amount?: number;
    currency?: string;
    status?: string;
  };
}

export async function processPaystackWebhook(payload: PaystackWebhookPayload, now = new Date()) {
  if (payload.event !== "charge.success") {
    return { handled: false, ignored: true, event: payload.event };
  }

  const reference = payload.data?.reference;
  if (!reference) {
    throw new AppError(400, "INVALID_WEBHOOK_PAYLOAD", "Missing payment reference.");
  }

  const booking = await prisma.booking.findUnique({
    where: { paymentReference: reference },
    include: { sessionType: true }
  });

  if (!booking) {
    return { handled: false, reason: "BOOKING_NOT_FOUND", reference };
  }

  if (booking.status === BookingStatus.CONFIRMED) {
    return { handled: true, idempotent: true, bookingId: booking.id, reference };
  }

  if (booking.status !== BookingStatus.PENDING_PAYMENT) {
    return {
      handled: false,
      idempotent: true,
      reason: `BOOKING_STATUS_${booking.status}`,
      bookingId: booking.id,
      reference
    };
  }

  const expectedPesewas = booking.sessionType.depositGHS * 100;
  const paidAmount = payload.data?.amount ?? 0;
  const currency = payload.data?.currency?.toUpperCase();

  if (currency !== "GHS" || paidAmount < expectedPesewas) {
    throw new AppError(
      400,
      "PAYMENT_VERIFICATION_MISMATCH",
      "Paid amount or currency does not match booking deposit."
    );
  }

  // Atomic conditional transition guarantees idempotency under concurrent webhook deliveries
  const transition = await prisma.booking.updateMany({
    where: {
      id: booking.id,
      status: BookingStatus.PENDING_PAYMENT
    },
    data: {
      status: BookingStatus.CONFIRMED,
      depositPaid: booking.sessionType.depositGHS,
      confirmedAt: now,
      expiresAt: null
    }
  });

  if (transition.count === 0) {
    return { handled: true, idempotent: true, bookingId: booking.id, reference };
  }

  const calendarEventId = await createCalendarEvent({
    bookingReference: booking.paymentReference,
    sessionName: booking.sessionType.name,
    artistName: booking.artistName,
    artistEmail: booking.artistEmail,
    artistPhone: booking.artistPhone,
    projectNotes: booking.projectNotes,
    startAt: booking.startAt,
    endAt: booking.endAt
  });

  if (calendarEventId) {
    await prisma.booking.update({
      where: { id: booking.id },
      data: { googleCalendarEventId: calendarEventId }
    });
  }

  await sendBookingConfirmedEmails({
    artistName: booking.artistName,
    artistEmail: booking.artistEmail,
    artistPhone: booking.artistPhone,
    sessionName: booking.sessionType.name,
    startAt: booking.startAt,
    durationMinutes: booking.sessionType.durationMinutes,
    depositGHS: booking.sessionType.depositGHS,
    totalPriceGHS: booking.sessionType.priceGHS,
    projectNotes: booking.projectNotes,
    reference: booking.paymentReference
  });

  return {
    handled: true,
    idempotent: false,
    bookingId: booking.id,
    reference,
    googleCalendarEventId: calendarEventId
  };
}

export async function cancelArtistBooking(
  bookingId: string,
  userId: string,
  now = new Date()
) {
  const env = getEnv();
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { sessionType: true }
  });

  if (!booking) {
    throw new AppError(404, "BOOKING_NOT_FOUND", "Booking not found.");
  }

  if (booking.userId !== userId) {
    throw new AppError(403, "FORBIDDEN", "You do not have permission to cancel this booking.");
  }

  if (
    booking.status !== BookingStatus.CONFIRMED &&
    booking.status !== BookingStatus.PENDING_PAYMENT
  ) {
    throw new AppError(
      409,
      "BOOKING_NOT_CANCELLABLE",
      `Bookings with status ${booking.status} cannot be cancelled.`
    );
  }

  if (booking.startAt.getTime() <= now.getTime()) {
    throw new AppError(
      409,
      "SESSION_ALREADY_STARTED",
      "Cannot cancel a session that has already started or passed."
    );
  }

  const hoursUntilStart = (booking.startAt.getTime() - now.getTime()) / (60 * 60 * 1000);
  const eligibleForRefund =
    booking.status === BookingStatus.CONFIRMED &&
    booking.depositPaid > 0 &&
    hoursUntilStart > env.CANCELLATION_FREE_HOURS;

  const refundAmountGHS = eligibleForRefund ? booking.depositPaid : 0;

  if (refundAmountGHS > 0) {
    await refundPaystackTransaction(booking.paymentReference, refundAmountGHS);
  }

  const updated = await prisma.booking.update({
    where: { id: booking.id },
    data: {
      status: BookingStatus.CANCELLED,
      cancelledAt: now,
      refundAmountGHS
    }
  });

  await deleteCalendarEvent(booking.googleCalendarEventId);

  await sendBookingCancelledEmails({
    artistName: booking.artistName,
    artistEmail: booking.artistEmail,
    sessionName: booking.sessionType.name,
    startAt: booking.startAt,
    reference: booking.paymentReference,
    refundAmountGHS,
    cancelledBy: "ARTIST"
  });

  return {
    id: updated.id,
    status: updated.status,
    refundAmountGHS,
    refundEligible: eligibleForRefund,
    cancellationWindowHours: env.CANCELLATION_FREE_HOURS
  };
}

export async function adminUpdateBooking(params: {
  bookingId: string;
  action: "CANCEL" | "RESCHEDULE" | "COMPLETE" | "NO_SHOW";
  startAt?: Date;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const booking = await prisma.booking.findUnique({
    where: { id: params.bookingId },
    include: { sessionType: true }
  });

  if (!booking) {
    throw new AppError(404, "BOOKING_NOT_FOUND", "Booking not found.");
  }

  if (params.action === "COMPLETE" || params.action === "NO_SHOW") {
    const nextStatus =
      params.action === "COMPLETE" ? BookingStatus.COMPLETED : BookingStatus.NO_SHOW;
    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new AppError(
        409,
        "INVALID_STATUS_TRANSITION",
        "Only CONFIRMED bookings can be marked as completed or no-show."
      );
    }
    return prisma.booking.update({
      where: { id: booking.id },
      data: { status: nextStatus },
      include: { sessionType: true }
    });
  }

  if (params.action === "CANCEL") {
    if (
      booking.status !== BookingStatus.CONFIRMED &&
      booking.status !== BookingStatus.PENDING_PAYMENT
    ) {
      throw new AppError(
        409,
        "BOOKING_NOT_CANCELLABLE",
        `Bookings with status ${booking.status} cannot be cancelled.`
      );
    }

    const refundAmountGHS =
      booking.status === BookingStatus.CONFIRMED && booking.depositPaid > 0
        ? booking.depositPaid
        : 0;

    if (refundAmountGHS > 0) {
      await refundPaystackTransaction(booking.paymentReference, refundAmountGHS);
    }

    const updated = await prisma.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.CANCELLED,
        cancelledAt: now,
        refundAmountGHS
      },
      include: { sessionType: true }
    });

    await deleteCalendarEvent(booking.googleCalendarEventId);

    await sendBookingCancelledEmails({
      artistName: booking.artistName,
      artistEmail: booking.artistEmail,
      sessionName: booking.sessionType.name,
      startAt: booking.startAt,
      reference: booking.paymentReference,
      refundAmountGHS,
      cancelledBy: "ADMIN"
    });

    return updated;
  }

  // RESCHEDULE
  if (!params.startAt) {
    throw new AppError(400, "START_AT_REQUIRED", "startAt is required to reschedule.");
  }
  if (
    booking.status !== BookingStatus.CONFIRMED &&
    booking.status !== BookingStatus.PENDING_PAYMENT
  ) {
    throw new AppError(
      409,
      "BOOKING_NOT_RESCHEDULABLE",
      `Bookings with status ${booking.status} cannot be rescheduled.`
    );
  }
  if (params.startAt.getTime() <= now.getTime()) {
    throw new AppError(400, "PAST_SLOT", "Cannot reschedule a session into the past.");
  }

  await assertSlotWithinStudioSchedule(params.startAt, booking.sessionType.durationMinutes);

  const newEndAt = new Date(
    params.startAt.getTime() + booking.sessionType.durationMinutes * 60_000
  );
  const newBlockedEndAt = new Date(
    newEndAt.getTime() + booking.sessionType.bufferMinutes * 60_000
  );
  const previousStartAt = booking.startAt;

  const updated = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('yodr_booking_slot_lock'))`;

      await tx.booking.updateMany({
        where: {
          id: { not: booking.id },
          status: BookingStatus.PENDING_PAYMENT,
          expiresAt: { lte: now },
          startAt: { lt: newBlockedEndAt },
          blockedEndAt: { gt: params.startAt }
        },
        data: {
          status: BookingStatus.CANCELLED,
          cancelledAt: now
        }
      });

      const conflict = await tx.booking.findFirst({
        where: {
          id: { not: booking.id },
          OR: [
            { status: BookingStatus.CONFIRMED },
            {
              status: BookingStatus.PENDING_PAYMENT,
              expiresAt: { gt: now }
            }
          ],
          startAt: { lt: newBlockedEndAt },
          blockedEndAt: { gt: params.startAt }
        },
        select: { id: true }
      });

      if (conflict) {
        throw new AppError(
          409,
          "SLOT_UNAVAILABLE",
          "The requested reschedule slot overlaps another booking."
        );
      }

      return tx.booking.update({
        where: { id: booking.id },
        data: {
          startAt: params.startAt,
          endAt: newEndAt,
          blockedEndAt: newBlockedEndAt,
          reminderSentAt: null
        },
        include: { sessionType: true }
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  if (booking.googleCalendarEventId) {
    await updateCalendarEvent({
      eventId: booking.googleCalendarEventId,
      startAt: updated.startAt,
      endAt: updated.endAt
    });
  }

  await sendBookingRescheduledEmail({
    artistName: updated.artistName,
    artistEmail: updated.artistEmail,
    sessionName: updated.sessionType.name,
    previousStartAt,
    newStartAt: updated.startAt,
    reference: updated.paymentReference
  });

  return updated;
}

export async function expirePendingBookings(now = new Date()) {
  const result = await prisma.booking.updateMany({
    where: {
      status: BookingStatus.PENDING_PAYMENT,
      expiresAt: { lte: now }
    },
    data: {
      status: BookingStatus.CANCELLED,
      cancelledAt: now
    }
  });

  return { expiredCount: result.count };
}
