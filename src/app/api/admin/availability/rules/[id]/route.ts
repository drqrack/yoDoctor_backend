import { AppError, handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateAvailabilityRuleSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    await requireAdmin();
    const body = await parseJsonBody(request, updateAvailabilityRuleSchema);

    const existing = await prisma.availabilityRule.findUnique({
      where: { id: context.params.id }
    });
    if (!existing) {
      throw new AppError(404, "RULE_NOT_FOUND", "Availability rule not found.");
    }

    const startTime = body.startTime ?? existing.startTime;
    const endTime = body.endTime ?? existing.endTime;
    if (startTime >= endTime) {
      throw new AppError(400, "VALIDATION_ERROR", "startTime must be before endTime.");
    }

    const rule = await prisma.availabilityRule.update({
      where: { id: context.params.id },
      data: { startTime, endTime }
    });

    return jsonOk({ rule });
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
    await prisma.availabilityRule.delete({
      where: { id: context.params.id }
    });
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
