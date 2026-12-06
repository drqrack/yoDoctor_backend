import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { availabilityRuleSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAdmin();
    const rules = await prisma.availabilityRule.findMany({
      orderBy: { dayOfWeek: "asc" }
    });
    return jsonOk({ rules });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const body = await parseJsonBody(request, availabilityRuleSchema);

    const rule = await prisma.availabilityRule.upsert({
      where: { dayOfWeek: body.dayOfWeek },
      update: {
        startTime: body.startTime,
        endTime: body.endTime
      },
      create: body
    });

    return jsonOk({ rule }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
