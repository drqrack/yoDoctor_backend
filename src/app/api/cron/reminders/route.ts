import { BookingStatus } from "@prisma/client";
import { handleApiError, jsonOk } from "@/lib/api-response";
import { verifyCronSecret } from "@/lib/cron-auth";
import { sendBookingReminderEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

async function handleReminders(request: Request) {
  try {
    verifyCronSecret(request);
    const now = new Date();
    const windowEnd = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const dueBookings = await prisma.booking.findMany({
      where: {
        status: BookingStatus.CONFIRMED,
        reminderSentAt: null,
        startAt: {
          gt: now,
          lte: windowEnd
        }
      },
      include: {
        sessionType: {
          select: { name: true }
        }
      }
    });

    let sentCount = 0;
    for (const booking of dueBookings) {
      await sendBookingReminderEmail({
        artistName: booking.artistName,
        artistEmail: booking.artistEmail,
        sessionName: booking.sessionType.name,
        startAt: booking.startAt,
        reference: booking.paymentReference
      });

      await prisma.booking.update({
        where: { id: booking.id },
        data: { reminderSentAt: new Date() }
      });
      sentCount += 1;
    }

    return jsonOk({ ok: true, sentCount });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  return handleReminders(request);
}

export async function GET(request: Request) {
  return handleReminders(request);
}
