import { AppError, handleApiError, jsonOk } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { formatUtcInStudioTimezone, getStudioTimezone } from "@/lib/timezone";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: { reference: string } }
) {
  try {
    const reference = context.params.reference?.trim();
    if (!reference) {
      throw new AppError(400, "INVALID_REFERENCE", "Booking reference is required.");
    }

    const booking = await prisma.booking.findUnique({
      where: { paymentReference: reference },
      include: {
        sessionType: {
          select: {
            id: true,
            name: true,
            slug: true,
            durationMinutes: true,
            priceGHS: true,
            depositGHS: true
          }
        }
      }
    });

    if (!booking) {
      throw new AppError(404, "BOOKING_NOT_FOUND", "Booking not found.");
    }

    return jsonOk({
      booking: {
        id: booking.id,
        reference: booking.paymentReference,
        status: booking.status,
        artistName: booking.artistName,
        startAt: booking.startAt.toISOString(),
        endAt: booking.endAt.toISOString(),
        localStartFormatted: formatUtcInStudioTimezone(booking.startAt),
        timezone: getStudioTimezone(),
        depositPaid: booking.depositPaid,
        refundAmountGHS: booking.refundAmountGHS,
        expiresAt: booking.expiresAt?.toISOString() ?? null,
        confirmedAt: booking.confirmedAt?.toISOString() ?? null,
        sessionType: booking.sessionType
      }
    });
  } catch (error) {
    return handleApiError(error);
  }
}
