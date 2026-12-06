import { AppError, handleApiError, jsonOk } from "@/lib/api-response";
import { PaystackWebhookPayload, processPaystackWebhook } from "@/lib/bookings";
import { verifyPaystackWebhookSignature } from "@/lib/paystack";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-paystack-signature");

    if (!verifyPaystackWebhookSignature(rawBody, signature)) {
      throw new AppError(401, "INVALID_WEBHOOK_SIGNATURE", "Invalid Paystack signature.");
    }

    let payload: PaystackWebhookPayload;
    try {
      payload = JSON.parse(rawBody) as PaystackWebhookPayload;
    } catch {
      throw new AppError(400, "INVALID_JSON", "Webhook body must be valid JSON.");
    }

    const result = await processPaystackWebhook(payload);
    return jsonOk({ received: true, ...result });
  } catch (error) {
    return handleApiError(error);
  }
}
