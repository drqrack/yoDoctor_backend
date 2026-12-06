import { handleApiError, jsonOk } from "@/lib/api-response";
import { expirePendingBookings } from "@/lib/bookings";
import { verifyCronSecret } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";

async function handleExpire(request: Request) {
  try {
    verifyCronSecret(request);
    const result = await expirePendingBookings();
    return jsonOk({ ok: true, ...result });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  return handleExpire(request);
}

export async function GET(request: Request) {
  return handleExpire(request);
}
