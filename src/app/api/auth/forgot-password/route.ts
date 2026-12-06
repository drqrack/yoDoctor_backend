import { AuthTokenType } from "@prisma/client";
import { handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { issueAuthToken } from "@/lib/auth";
import { sendPasswordResetEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { forgotPasswordSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, "auth:forgot-password", {
      limit: 10,
      windowMs: 15 * 60_000
    });
    const body = await parseJsonBody(request, forgotPasswordSchema);
    const normalizedEmail = body.email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, name: true, email: true }
    });

    if (user) {
      const token = await issueAuthToken(user.id, AuthTokenType.PASSWORD_RESET, 1);
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        token
      });
    }

    return jsonOk({
      message: "If an account exists for that email, a password reset link has been sent."
    });
  } catch (error) {
    return handleApiError(error);
  }
}
