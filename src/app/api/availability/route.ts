import { handleApiError, jsonOk } from "@/lib/api-response";
import { getAvailableSlotsForDate } from "@/lib/availability";
import { availabilityQuerySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const parsed = availabilityQuerySchema.parse({
      sessionTypeId: url.searchParams.get("sessionTypeId") ?? "",
      date: url.searchParams.get("date") ?? ""
    });

    const data = await getAvailableSlotsForDate(parsed.sessionTypeId, parsed.date);
    return jsonOk(data);
  } catch (error) {
    return handleApiError(error);
  }
}
