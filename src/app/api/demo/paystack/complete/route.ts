import { BookingStatus } from "@prisma/client";
import { z } from "zod";
import { AppError, handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { processPaystackWebhook } from "@/lib/bookings";
import { getEnv } from "@/lib/env";
import { prisma } from "@/lib/prisma";

const demoCompleteSchema = z.object({
  reference: z.string().trim().min(3),
  outcome: z.enum(["SUCCESS", "CANCEL"]).default("SUCCESS")
});

export async function POST(request: Request) {
  try {
    const env = getEnv();
    if (!env.PAYSTACK_DEMO_MODE) {
      throw new AppError(
        403,
        "DEMO_MODE_DISABLED",
        "Demo payment endpoint is disabled when PAYSTACK_DEMO_MODE is false."
      );
    }

    const body = await parseJsonBody(request, demoCompleteSchema);

    const booking = await prisma.booking.findUnique({
      where: { paymentReference: body.reference },
      include: { sessionType: true }
    });

    if (!booking) {
      throw new AppError(404, "BOOKING_NOT_FOUND", "Booking not found.");
    }

    if (body.outcome === "CANCEL") {
      if (booking.status === BookingStatus.PENDING_PAYMENT) {
        await prisma.booking.update({
          where: { id: booking.id },
          data: {
            status: BookingStatus.CANCELLED,
            cancelledAt: new Date()
          }
        });
      }
      return jsonOk({
        demo: true,
        outcome: "CANCELLED",
        reference: booking.paymentReference,
        redirectUrl: `/bookings/confirmation?reference=${encodeURIComponent(
          booking.paymentReference
        )}`
      });
    }

    const result = await processPaystackWebhook({
      event: "charge.success",
      data: {
        reference: booking.paymentReference,
        amount: booking.sessionType.depositGHS * 100,
        currency: "GHS",
        status: "success"
      }
    });

    return jsonOk({
      demo: true,
      outcome: "SUCCESS",
      ...result,
      redirectUrl: `/bookings/confirmation?reference=${encodeURIComponent(
        booking.paymentReference
      )}`
    });
  } catch (error) {
    return handleApiError(error);
  }
}
