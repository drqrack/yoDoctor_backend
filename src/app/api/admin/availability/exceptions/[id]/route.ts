import { AppError, handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatUtcDateOnly } from "@/lib/timezone";
import { updateAvailabilityExceptionSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    await requireAdmin();
    const body = await parseJsonBody(request, updateAvailabilityExceptionSchema);

    const existing = await prisma.availabilityException.findUnique({
      where: { id: context.params.id }
    });
    if (!existing) {
      throw new AppError(404, "EXCEPTION_NOT_FOUND", "Availability exception not found.");
    }

    const isBlocked = body.isBlocked ?? existing.isBlocked;
    const startTime = isBlocked ? null : (body.startTime !== undefined ? body.startTime : existing.startTime);
    const endTime = isBlocked ? null : (body.endTime !== undefined ? body.endTime : existing.endTime);

    if (!isBlocked && ((startTime && !endTime) || (!startTime && endTime) || (startTime && endTime && startTime >= endTime))) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Non-blocked override requires valid startTime < endTime."
      );
    }

    const exception = await prisma.availabilityException.update({
      where: { id: context.params.id },
      data: {
        isBlocked,
        startTime,
        endTime,
        ...(body.note !== undefined ? { note: body.note } : {})
      }
    });

    return jsonOk({
      exception: {
        ...exception,
        date: formatUtcDateOnly(exception.date)
      }
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  try {
    await requireAdmin();
    await prisma.availabilityException.delete({
      where: { id: context.params.id }
    });
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
