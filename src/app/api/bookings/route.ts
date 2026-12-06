import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { getSessionUser } from "@/lib/auth";
import { createPendingBooking } from "@/lib/bookings";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createBookingSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, "bookings:create", { limit: 15, windowMs: 10 * 60_000 });
    const body = await parseJsonBody(request, createBookingSchema);
    const user = await getSessionUser();

    const result = await createPendingBooking({
      sessionTypeId: body.sessionTypeId,
      startAt: new Date(body.startAt),
      artistName: body.artistName,
      artistEmail: body.artistEmail,
      artistPhone: body.artistPhone,
      projectNotes: body.projectNotes,
      userId: user?.id ?? null
    });

    return jsonOk(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
