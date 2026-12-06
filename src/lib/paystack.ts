import crypto from "node:crypto";
import { AppError } from "./api-response";
import { getEnv, requireEnvVar } from "./env";

const PAYSTACK_BASE_URL = "https://api.paystack.co";

export interface PaystackInitializeParams {
  email: string;
  amountGHS: number;
  reference: string;
  callbackUrl?: string;
  metadata?: Record<string, unknown>;
}

export interface PaystackInitializeResult {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

export async function initializePaystackTransaction(
  params: PaystackInitializeParams
): Promise<PaystackInitializeResult> {
  const env = getEnv();
  const amountPesewas = Math.round(params.amountGHS * 100);

  if (amountPesewas <= 0) {
    throw new AppError(400, "INVALID_PAYMENT_AMOUNT", "Deposit amount must be positive.");
  }

  if (env.PAYSTACK_DEMO_MODE) {
    const baseUrl = env.APP_URL.replace(/\/$/, "");
    return {
      authorizationUrl: `${baseUrl}/demo-checkout?reference=${encodeURIComponent(
        params.reference
      )}`,
      accessCode: `demo_${params.reference}`,
      reference: params.reference
    };
  }

  const secretKey = requireEnvVar("PAYSTACK_SECRET_KEY");

  const response = await fetch(`${PAYSTACK_BASE_URL}/transaction/initialize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      email: params.email,
      amount: amountPesewas,
      currency: "GHS",
      reference: params.reference,
      callback_url:
        params.callbackUrl ??
        env.PAYSTACK_CALLBACK_URL ??
        `${env.APP_URL}/bookings/confirmation?reference=${encodeURIComponent(params.reference)}`,
      metadata: params.metadata
    })
  });

  const payload = (await response.json()) as {
    status: boolean;
    message?: string;
    data?: {
      authorization_url: string;
      access_code: string;
      reference: string;
    };
  };

  if (!response.ok || !payload.status || !payload.data) {
    throw new AppError(
      502,
      "PAYSTACK_INIT_FAILED",
      payload.message || "Failed to initialize Paystack transaction."
    );
  }

  return {
    authorizationUrl: payload.data.authorization_url,
    accessCode: payload.data.access_code,
    reference: payload.data.reference
  };
}

export async function refundPaystackTransaction(
  reference: string,
  amountGHS?: number
): Promise<{ refunded: boolean; message?: string }> {
  const env = getEnv();
  if (env.PAYSTACK_DEMO_MODE) {
    return {
      refunded: true,
      message: `Demo refund processed for ${reference}`
    };
  }

  const secretKey = requireEnvVar("PAYSTACK_SECRET_KEY");
  const body: Record<string, unknown> = { transaction: reference };
  if (typeof amountGHS === "number" && amountGHS > 0) {
    body.amount = Math.round(amountGHS * 100);
  }

  const response = await fetch(`${PAYSTACK_BASE_URL}/refund`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  const payload = (await response.json()) as {
    status: boolean;
    message?: string;
  };

  if (!response.ok || !payload.status) {
    throw new AppError(
      502,
      "PAYSTACK_REFUND_FAILED",
      payload.message || "Failed to issue Paystack refund."
    );
  }

  return { refunded: true, message: payload.message };
}

export function verifyPaystackWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secretKey = process.env.PAYSTACK_SECRET_KEY
): boolean {
  if (!signatureHeader || !secretKey) {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha512", secretKey)
    .update(rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const receivedBuf = Buffer.from(signatureHeader.trim(), "utf8");

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}
