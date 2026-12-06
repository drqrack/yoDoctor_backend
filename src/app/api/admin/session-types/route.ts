import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createSessionTypeSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAdmin();
    const sessionTypes = await prisma.sessionType.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }]
    });
    return jsonOk({ sessionTypes });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const body = await parseJsonBody(request, createSessionTypeSchema);

    const sessionType = await prisma.sessionType.create({
      data: body
    });

    return jsonOk({ sessionType }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
