import { AuthTokenType, Role } from "@prisma/client";
import { AppError, handleApiError, jsonOk, parseJsonBody } from "@/lib/api-response";
import { hashPassword, issueAuthToken } from "@/lib/auth";
import { sendVerificationEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { signupSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, "auth:signup", { limit: 10, windowMs: 15 * 60_000 });
    const body = await parseJsonBody(request, signupSchema);
    const normalizedEmail = body.email.trim().toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true }
    });

    if (existing) {
      throw new AppError(409, "EMAIL_ALREADY_EXISTS", "An account with this email already exists.");
    }

    const passwordHash = await hashPassword(body.password);

    const { user, linkedBookingsCount } = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          name: body.name.trim(),
          email: normalizedEmail,
          passwordHash,
          phone: body.phone?.trim() || null,
          role: Role.ARTIST
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          emailVerifiedAt: true,
          createdAt: true
        }
      });

      // Automatically link any guest bookings made with this email
      const linked = await tx.booking.updateMany({
        where: {
          userId: null,
          artistEmail: {
            equals: normalizedEmail,
            mode: "insensitive"
          }
        },
        data: {
          userId: createdUser.id
        }
      });

      return { user: createdUser, linkedBookingsCount: linked.count };
    });

    const token = await issueAuthToken(user.id, AuthTokenType.EMAIL_VERIFICATION, 24);
    await sendVerificationEmail({
      to: user.email,
      name: user.name,
      token
    });

    return jsonOk(
      {
        user,
        linkedBookingsCount,
        message: "Account created. Please check your email to verify your address."
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
