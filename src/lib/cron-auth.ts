import crypto from "node:crypto";
import { AppError } from "./api-response";

export function verifyCronSecret(request: Request): void {
  const configured = process.env.CRON_SECRET;
  if (!configured) {
    throw new AppError(500, "CRON_NOT_CONFIGURED", "CRON_SECRET is not configured.");
  }

  const authHeader = request.headers.get("authorization");
  const headerSecret = request.headers.get("x-cron-secret");

  let candidate = "";
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    candidate = authHeader.slice(7).trim();
  } else if (headerSecret) {
    candidate = headerSecret.trim();
  }

  const expectedBuf = Buffer.from(configured, "utf8");
  const candidateBuf = Buffer.from(candidate, "utf8");

  if (
    expectedBuf.length === 0 ||
    expectedBuf.length !== candidateBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, candidateBuf)
  ) {
    throw new AppError(401, "UNAUTHORIZED", "Invalid cron secret.");
  }
}
