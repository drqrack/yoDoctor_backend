import { handleApiError, jsonOk } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { cancelArtistBooking } from "@/lib/bookings";

export async function POST(
  _request: Request,
  context: { params: { id: string } }
) {
  try {
    const user = await requireAuth();
    const result = await cancelArtistBooking(context.params.id, user.id);
    return jsonOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
