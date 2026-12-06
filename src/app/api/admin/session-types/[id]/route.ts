import { Prisma } from "@prisma/client";
import { AppError, handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateSessionTypeSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    await requireAdmin();
    const body = await parseJsonBody(request, updateSessionTypeSchema);

    const existing = await prisma.sessionType.findUnique({
      where: { id: context.params.id }
    });
    if (!existing) {
      throw new AppError(404, "SESSION_TYPE_NOT_FOUND", "Session type not found.");
    }

    const nextPrice = body.priceGHS ?? existing.priceGHS;
    const nextDeposit = body.depositGHS ?? existing.depositGHS;
    if (nextDeposit > nextPrice) {
      throw new AppError(400, "VALIDATION_ERROR", "depositGHS cannot exceed priceGHS.");
    }

    const sessionType = await prisma.sessionType.update({
      where: { id: context.params.id },
      data: body
    });

    return jsonOk({ sessionType });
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
    try {
      await prisma.sessionType.delete({
        where: { id: context.params.id }
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
        throw new AppError(
          409,
          "SESSION_TYPE_IN_USE",
          "Cannot delete a session type that has existing bookings. Set isActive=false instead."
        );
      }
      throw err;
    }

    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
