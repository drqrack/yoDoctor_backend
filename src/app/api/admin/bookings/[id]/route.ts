import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { requireAdmin } from "@/lib/auth";
import { adminUpdateBooking } from "@/lib/bookings";
import { adminPatchBookingSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    await requireAdmin();
    const body = await parseJsonBody(request, adminPatchBookingSchema);

    const booking = await adminUpdateBooking({
      bookingId: context.params.id,
      action: body.action,
      startAt: body.startAt ? new Date(body.startAt) : undefined
    });

    return jsonOk({ booking });
  } catch (error) {
    return handleApiError(error);
  }
}
