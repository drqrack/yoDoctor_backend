import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatUtcDateOnly, toUtcDateOnly } from "@/lib/timezone";
import { availabilityExceptionSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAdmin();
    const exceptions = await prisma.availabilityException.findMany({
      orderBy: { date: "asc" }
    });
    return jsonOk({
      exceptions: exceptions.map((ex) => ({
        ...ex,
        date: formatUtcDateOnly(ex.date)
      }))
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const body = await parseJsonBody(request, availabilityExceptionSchema);
    const utcDate = toUtcDateOnly(body.date);

    const exception = await prisma.availabilityException.upsert({
      where: { date: utcDate },
      update: {
        isBlocked: body.isBlocked,
        startTime: body.isBlocked ? null : (body.startTime ?? null),
        endTime: body.isBlocked ? null : (body.endTime ?? null),
        note: body.note ?? null
      },
      create: {
        date: utcDate,
        isBlocked: body.isBlocked,
        startTime: body.isBlocked ? null : (body.startTime ?? null),
        endTime: body.isBlocked ? null : (body.endTime ?? null),
        note: body.note ?? null
      }
    });

    return jsonOk(
      {
        exception: {
          ...exception,
          date: formatUtcDateOnly(exception.date)
        }
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
