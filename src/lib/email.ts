import { Resend } from "resend";
import { getEnv } from "./env";
import {
  bookingCancelledTemplate,
  bookingConfirmationAdminTemplate,
  bookingConfirmationArtistTemplate,
  bookingReminderTemplate,
  bookingRescheduledTemplate,
  passwordResetTemplate,
  verifyEmailTemplate
} from "./email-templates";
import { formatUtcInStudioTimezone } from "./timezone";

let resendClient: Resend | null = null;

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return null;
  }
  if (!resendClient) {
    resendClient = new Resend(apiKey);
  }
  return resendClient;
}

export async function sendEmail(params: {
  to: string | string[];
  subject: string;
  html: string;
}) {
  const env = getEnv();
  const client = getResendClient();
  if (!client) {
    console.warn("[Email] RESEND_API_KEY not configured; skipping send:", params.subject);
    return { skipped: true };
  }

  const result = await client.emails.send({
    from: env.EMAIL_FROM,
    to: params.to,
    subject: params.subject,
    html: params.html
  });

  if (result.error) {
    console.error("[Email] Resend error:", result.error);
  }

  return result;
}

export async function sendVerificationEmail(params: {
  to: string;
  name: string;
  token: string;
}) {
  const env = getEnv();
  const verifyUrl = `${env.APP_URL.replace(/\/$/, "")}/api/auth/verify-email?token=${encodeURIComponent(
    params.token
  )}`;
  await sendEmail({
    to: params.to,
    subject: "Verify your email — yo Dr.",
    html: verifyEmailTemplate({ name: params.name, verifyUrl })
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  name: string;
  token: string;
}) {
  const env = getEnv();
  const resetUrl = `${env.APP_URL.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(
    params.token
  )}`;
  await sendEmail({
    to: params.to,
    subject: "Reset your password — yo Dr.",
    html: passwordResetTemplate({ name: params.name, resetUrl })
  });
}

export async function sendBookingConfirmedEmails(params: {
  artistName: string;
  artistEmail: string;
  artistPhone: string;
  sessionName: string;
  startAt: Date;
  durationMinutes: number;
  depositGHS: number;
  totalPriceGHS: number;
  projectNotes?: string | null;
  reference: string;
}) {
  const env = getEnv();
  const formattedTime = formatUtcInStudioTimezone(params.startAt);
  const statusUrl = `${env.APP_URL.replace(/\/$/, "")}/bookings/confirmation?reference=${encodeURIComponent(
    params.reference
  )}`;

  await Promise.all([
    sendEmail({
      to: params.artistEmail,
      subject: `Session Confirmed: ${params.sessionName} (${formattedTime}) — yo Dr.`,
      html: bookingConfirmationArtistTemplate({
        artistName: params.artistName,
        sessionName: params.sessionName,
        formattedTime,
        durationMinutes: params.durationMinutes,
        depositGHS: params.depositGHS,
        totalPriceGHS: params.totalPriceGHS,
        reference: params.reference,
        statusUrl
      })
    }),
    sendEmail({
      to: env.ADMIN_EMAIL,
      subject: `New Confirmed Booking: ${params.artistName} — ${params.sessionName}`,
      html: bookingConfirmationAdminTemplate({
        artistName: params.artistName,
        artistEmail: params.artistEmail,
        artistPhone: params.artistPhone,
        sessionName: params.sessionName,
        formattedTime,
        depositGHS: params.depositGHS,
        projectNotes: params.projectNotes,
        reference: params.reference
      })
    })
  ]);
}

export async function sendBookingReminderEmail(params: {
  artistName: string;
  artistEmail: string;
  sessionName: string;
  startAt: Date;
  reference: string;
}) {
  const env = getEnv();
  const formattedTime = formatUtcInStudioTimezone(params.startAt);
  await sendEmail({
    to: params.artistEmail,
    subject: `Reminder: ${params.sessionName} tomorrow (${formattedTime}) — yo Dr.`,
    html: bookingReminderTemplate({
      artistName: params.artistName,
      sessionName: params.sessionName,
      formattedTime,
      reference: params.reference,
      studioAddress: env.STUDIO_ADDRESS
    })
  });
}

export async function sendBookingCancelledEmails(params: {
  artistName: string;
  artistEmail: string;
  sessionName: string;
  startAt: Date;
  reference: string;
  refundAmountGHS: number;
  cancelledBy: "ARTIST" | "ADMIN";
}) {
  const env = getEnv();
  const formattedTime = formatUtcInStudioTimezone(params.startAt);

  const tasks = [
    sendEmail({
      to: params.artistEmail,
      subject: `Session Cancelled: ${params.sessionName} (${params.reference}) — yo Dr.`,
      html: bookingCancelledTemplate({
        artistName: params.artistName,
        sessionName: params.sessionName,
        formattedTime,
        reference: params.reference,
        refundAmountGHS: params.refundAmountGHS,
        cancelledBy: params.cancelledBy
      })
    })
  ];

  if (params.cancelledBy === "ARTIST") {
    tasks.push(
      sendEmail({
        to: env.ADMIN_EMAIL,
        subject: `Artist Cancelled Booking: ${params.artistName} (${params.reference})`,
        html: bookingCancelledTemplate({
          artistName: params.artistName,
          sessionName: params.sessionName,
          formattedTime,
          reference: params.reference,
          refundAmountGHS: params.refundAmountGHS,
          cancelledBy: params.cancelledBy
        })
      })
    );
  }

  await Promise.all(tasks);
}

export async function sendBookingRescheduledEmail(params: {
  artistName: string;
  artistEmail: string;
  sessionName: string;
  previousStartAt: Date;
  newStartAt: Date;
  reference: string;
}) {
  const previousTime = formatUtcInStudioTimezone(params.previousStartAt);
  const newTime = formatUtcInStudioTimezone(params.newStartAt);

  await sendEmail({
    to: params.artistEmail,
    subject: `Session Rescheduled: ${params.sessionName} (${newTime}) — yo Dr.`,
    html: bookingRescheduledTemplate({
      artistName: params.artistName,
      sessionName: params.sessionName,
      previousTime,
      newTime,
      reference: params.reference
    })
  });
}
