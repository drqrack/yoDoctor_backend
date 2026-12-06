import { AuthTokenType } from "@prisma/client";
import { AppError, handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { hashPassword, hashToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, "auth:reset-password", {
      limit: 10,
      windowMs: 15 * 60_000
    });
    const body = await parseJsonBody(request, resetPasswordSchema);
    const tokenHash = hashToken(body.token);
    const now = new Date();

    const record = await prisma.authToken.findUnique({
      where: { tokenHash }
    });

    if (
      !record ||
      record.type !== AuthTokenType.PASSWORD_RESET ||
      record.usedAt !== null ||
      record.expiresAt.getTime() <= now.getTime()
    ) {
      throw new AppError(400, "INVALID_OR_EXPIRED_TOKEN", "Reset token is invalid or expired.");
    }

    const passwordHash = await hashPassword(body.password);

    await prisma.$transaction([
      prisma.authToken.update({
        where: { id: record.id },
        data: { usedAt: now }
      }),
      prisma.user.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          emailVerifiedAt: now
        }
      })
    ]);

    return jsonOk({ reset: true, message: "Password updated successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
