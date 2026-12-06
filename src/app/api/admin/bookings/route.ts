import { Prisma } from "@prisma/client";
import { handleApiError, jsonOk } from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getStudioDayInfo } from "@/lib/timezone";
import { adminBookingsQuerySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireAdmin();
    const url = new URL(request.url);
    const parsed = adminBookingsQuerySchema.parse({
      status: url.searchParams.get("status") || undefined,
      from: url.searchParams.get("from") || undefined,
      to: url.searchParams.get("to") || undefined,
      search: url.searchParams.get("search") || undefined
    });

    const where: Prisma.BookingWhereInput = {};

    if (parsed.status) {
      where.status = parsed.status;
    }

    if (parsed.from || parsed.to) {
      where.startAt = {};
      if (parsed.from) {
        where.startAt.gte = getStudioDayInfo(parsed.from).startUtc;
      }
      if (parsed.to) {
        where.startAt.lt = getStudioDayInfo(parsed.to).endUtc;
      }
    }

    if (parsed.search) {
      where.OR = [
        { artistName: { contains: parsed.search, mode: "insensitive" } },
        { artistEmail: { contains: parsed.search, mode: "insensitive" } },
        { artistPhone: { contains: parsed.search, mode: "insensitive" } },
        { paymentReference: { contains: parsed.search, mode: "insensitive" } }
      ];
    }

    const bookings = await prisma.booking.findMany({
      where,
      orderBy: { startAt: "asc" },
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
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    });

    return jsonOk({ bookings });
  } catch (error) {
    return handleApiError(error);
  }
}
