import { handleApiError, jsonOk } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAuth();
    const now = new Date();

    const bookings = await prisma.booking.findMany({
      where: { userId: user.id },
      orderBy: { startAt: "desc" },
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

    const upcoming = bookings
      .filter((b) => b.startAt.getTime() >= now.getTime() && b.status !== "CANCELLED")
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

    const past = bookings.filter(
      (b) => b.startAt.getTime() < now.getTime() || b.status === "CANCELLED"
    );

    return jsonOk({
      upcoming,
      past,
      bookings
    });
  } catch (error) {
    return handleApiError(error);
  }
}
