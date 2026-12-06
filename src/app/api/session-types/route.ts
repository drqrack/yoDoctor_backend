import { handleApiError, jsonOk } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sessionTypes = await prisma.sessionType.findMany({
      where: { isActive: true },
      orderBy: [{ priceGHS: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        durationMinutes: true,
        priceGHS: true,
        depositGHS: true,
        bufferMinutes: true
      }
    });

    return jsonOk({ sessionTypes });
  } catch (error) {
    return handleApiError(error);
  }
}
