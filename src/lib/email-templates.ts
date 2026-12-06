import { getEnv } from "./env";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface EmailShellOptions {
  preheader: string;
  eyebrow: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}

export function getEmailLogoUrl(): string {
  const env = getEnv();
  return env.EMAIL_LOGO_URL || `${env.APP_URL.replace(/\/$/, "")}/assets/logo/logo-on-black.png`;
}

export function renderBrandedEmail(options: EmailShellOptions): string {
  const env = getEnv();
  const logoUrl = getEmailLogoUrl();

  const ctaHtml =
    options.ctaLabel && options.ctaUrl
      ? `
        <div style="margin: 28px 0 8px 0;">
          <a href="${escapeHtml(options.ctaUrl)}"
             style="display:inline-block;background-color:#c6ff3d;color:#0a0a0a;font-weight:700;font-size:14px;text-decoration:none;padding:14px 24px;border-radius:8px;letter-spacing:0.2px;">
            ${escapeHtml(options.ctaLabel)}
          </a>
        </div>
      `
      : "";

  const footerNoteHtml = options.footerNote
    ? `<p style="margin:16px 0 0 0;color:#9ca3af;font-size:12px;line-height:1.5;">${escapeHtml(
        options.footerNote
      )}</p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(options.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#050505;color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(
    options.preheader
  )}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#050505;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#111111;border:1px solid #262626;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 20px 32px;background-color:#0a0a0a;border-bottom:1px solid #222222;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" valign="middle">
                    <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(
                      env.STUDIO_NAME
                    )}" height="36" style="display:block;height:36px;width:auto;border:0;" />
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;border:1px solid #c6ff3d;color:#c6ff3d;font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;padding:4px 10px;border-radius:999px;">
                      ${escapeHtml(options.eyebrow)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 16px 0;font-size:24px;line-height:1.25;font-weight:700;color:#ffffff;">
                ${escapeHtml(options.heading)}
              </h1>
              <div style="color:#e5e7eb;font-size:15px;line-height:1.6;">
                ${options.bodyHtml}
              </div>
              ${ctaHtml}
              ${footerNoteHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background-color:#0a0a0a;border-top:1px solid #222222;color:#9ca3af;font-size:12px;line-height:1.5;">
              <strong style="color:#c6ff3d;">${escapeHtml(env.STUDIO_NAME)}</strong> • Studio Sessions with ${escapeHtml(
                env.STUDIO_PRODUCER_NAME
              )} • ${escapeHtml(env.STUDIO_ADDRESS)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderDetailRows(rows: Array<{ label: string; value: string }>): string {
  const items = rows
    .map(
      (row) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #262626;color:#9ca3af;font-size:13px;width:38%;vertical-align:top;">
          ${escapeHtml(row.label)}
        </td>
        <td style="padding:10px 0;border-bottom:1px solid #262626;color:#ffffff;font-size:14px;font-weight:600;text-align:right;vertical-align:top;">
          ${escapeHtml(row.value)}
        </td>
      </tr>`
    )
    .join("");

  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;background-color:#171717;border:1px solid #262626;border-radius:10px;padding:4px 16px;">${items}</table>`;
}

export function bookingConfirmationArtistTemplate(params: {
  artistName: string;
  sessionName: string;
  formattedTime: string;
  durationMinutes: number;
  depositGHS: number;
  totalPriceGHS: number;
  reference: string;
  statusUrl: string;
}) {
  const balanceGHS = Math.max(0, params.totalPriceGHS - params.depositGHS);
  return renderBrandedEmail({
    preheader: `Your ${params.sessionName} session at yo Dr. is confirmed.`,
    eyebrow: "Session Confirmed",
    heading: `Locked in, ${params.artistName}.`,
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Your deposit has been received and your studio session with <strong style="color:#c6ff3d;">Dr. Crack</strong> is officially confirmed.</p>
      ${renderDetailRows([
        { label: "Session", value: params.sessionName },
        { label: "Date & Time", value: params.formattedTime },
        { label: "Duration", value: `${params.durationMinutes} mins` },
        { label: "Deposit Paid", value: `GHS ${params.depositGHS}` },
        { label: "Balance Due at Studio", value: `GHS ${balanceGHS}` },
        { label: "Reference", value: params.reference }
      ])}
      <p style="margin:12px 0 0 0;color:#d1d5db;font-size:13px;">Free cancellation with a full deposit refund is available up to 48 hours before your session start time.</p>
    `,
    ctaLabel: "View Booking Details",
    ctaUrl: params.statusUrl
  });
}

export function bookingConfirmationAdminTemplate(params: {
  artistName: string;
  artistEmail: string;
  artistPhone: string;
  sessionName: string;
  formattedTime: string;
  depositGHS: number;
  projectNotes?: string | null;
  reference: string;
}) {
  return renderBrandedEmail({
    preheader: `New confirmed booking from ${params.artistName}.`,
    eyebrow: "New Booking",
    heading: "New studio session confirmed",
    bodyHtml: `
      <p style="margin:0 0 12px 0;">A new paid session deposit has cleared via Paystack.</p>
      ${renderDetailRows([
        { label: "Artist", value: params.artistName },
        { label: "Email", value: params.artistEmail },
        { label: "Phone", value: params.artistPhone },
        { label: "Session", value: params.sessionName },
        { label: "Date & Time", value: params.formattedTime },
        { label: "Deposit Paid", value: `GHS ${params.depositGHS}` },
        { label: "Reference", value: params.reference }
      ])}
      ${
        params.projectNotes
          ? `<div style="margin-top:16px;padding:12px 14px;background-color:#171717;border-left:3px solid #c6ff3d;border-radius:6px;color:#e5e7eb;font-size:13px;"><strong style="color:#c6ff3d;">Project Notes:</strong><br/>${escapeHtml(
              params.projectNotes
            )}</div>`
          : ""
      }
    `
  });
}

export function bookingReminderTemplate(params: {
  artistName: string;
  sessionName: string;
  formattedTime: string;
  reference: string;
  studioAddress: string;
}) {
  return renderBrandedEmail({
    preheader: `Reminder: Your yo Dr. session is coming up tomorrow.`,
    eyebrow: "24h Reminder",
    heading: "See you at the studio soon.",
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Hey ${escapeHtml(params.artistName)}, just a quick reminder that your studio session with <strong style="color:#c6ff3d;">Dr. Crack</strong> is less than 24 hours away.</p>
      ${renderDetailRows([
        { label: "Session", value: params.sessionName },
        { label: "Date & Time", value: params.formattedTime },
        { label: "Location", value: params.studioAddress },
        { label: "Reference", value: params.reference }
      ])}
      <p style="margin:12px 0 0 0;color:#d1d5db;font-size:13px;">Please arrive 10 minutes early with your stems, beats, or references ready.</p>
    `
  });
}

export function bookingCancelledTemplate(params: {
  artistName: string;
  sessionName: string;
  formattedTime: string;
  reference: string;
  refundAmountGHS: number;
  cancelledBy: "ARTIST" | "ADMIN";
}) {
  const refundText =
    params.refundAmountGHS > 0
      ? `A full deposit refund of GHS ${params.refundAmountGHS} has been initiated to your payment method.`
      : "Per studio policy, no deposit refund applies for cancellations inside the 48-hour window.";

  return renderBrandedEmail({
    preheader: `Booking ${params.reference} has been cancelled.`,
    eyebrow: "Booking Cancelled",
    heading: "Your studio session was cancelled",
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Hi ${escapeHtml(params.artistName)}, ${
        params.cancelledBy === "ADMIN"
          ? "Dr. Crack has cancelled the studio session below."
          : "we've processed your cancellation request."
      }</p>
      ${renderDetailRows([
        { label: "Session", value: params.sessionName },
        { label: "Original Time", value: params.formattedTime },
        { label: "Reference", value: params.reference },
        { label: "Refund", value: params.refundAmountGHS > 0 ? `GHS ${params.refundAmountGHS}` : "GHS 0" }
      ])}
      <p style="margin:12px 0 0 0;color:#d1d5db;font-size:13px;">${escapeHtml(refundText)}</p>
    `
  });
}

export function bookingRescheduledTemplate(params: {
  artistName: string;
  sessionName: string;
  previousTime: string;
  newTime: string;
  reference: string;
}) {
  return renderBrandedEmail({
    preheader: `Your yo Dr. session has been moved to ${params.newTime}.`,
    eyebrow: "Session Rescheduled",
    heading: "Your session time has been updated",
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Hi ${escapeHtml(params.artistName)}, your studio session with <strong style="color:#c6ff3d;">Dr. Crack</strong> has been rescheduled.</p>
      ${renderDetailRows([
        { label: "Session", value: params.sessionName },
        { label: "Previous Time", value: params.previousTime },
        { label: "New Time", value: params.newTime },
        { label: "Reference", value: params.reference }
      ])}
    `
  });
}

export function verifyEmailTemplate(params: { name: string; verifyUrl: string }) {
  return renderBrandedEmail({
    preheader: "Verify your email address for yo Dr.",
    eyebrow: "Verify Email",
    heading: `Welcome to yo Dr., ${params.name}.`,
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Confirm your email address to activate your artist account, view your bookings, and manage upcoming sessions with Dr. Crack.</p>
    `,
    ctaLabel: "Verify Email Address",
    ctaUrl: params.verifyUrl,
    footerNote: "This verification link expires in 24 hours."
  });
}

export function passwordResetTemplate(params: { name: string; resetUrl: string }) {
  return renderBrandedEmail({
    preheader: "Reset your yo Dr. account password.",
    eyebrow: "Password Reset",
    heading: "Reset your password",
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Hi ${escapeHtml(params.name)}, we received a request to reset your password for yo Dr. Click the button below to choose a new password.</p>
    `,
    ctaLabel: "Reset Password",
    ctaUrl: params.resetUrl,
    footerNote: "If you didn't request this, you can safely ignore this email. Link expires in 1 hour."
  });
}
