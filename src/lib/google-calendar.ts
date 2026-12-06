import { google } from "googleapis";
import { getEnv } from "./env";
import { getStudioTimezone } from "./timezone";

function getCalendarClient() {
  const env = getEnv();
  if (!env.GOOGLE_CALENDAR_ENABLED) {
    return null;
  }

  if (!env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) {
    console.warn("[GoogleCalendar] Enabled, but service account credentials are missing.");
    return null;
  }

  const privateKey = env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.replace(/\\n/g, "\n");
  const auth = new google.auth.JWT({
    email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: privateKey,
    scopes: ["https://www.googleapis.com/auth/calendar"]
  });

  return {
    calendar: google.calendar({ version: "v3", auth }),
    calendarId: env.GOOGLE_CALENDAR_ID
  };
}

export async function createCalendarEvent(params: {
  bookingReference: string;
  sessionName: string;
  artistName: string;
  artistEmail: string;
  artistPhone: string;
  projectNotes?: string | null;
  startAt: Date;
  endAt: Date;
}): Promise<string | null> {
  const client = getCalendarClient();
  if (!client) return null;

  try {
    const timezone = getStudioTimezone();
    const response = await client.calendar.events.insert({
      calendarId: client.calendarId,
      requestBody: {
        summary: `yo Dr. • ${params.sessionName} — ${params.artistName}`,
        description: [
          `Reference: ${params.bookingReference}`,
          `Artist: ${params.artistName}`,
          `Email: ${params.artistEmail}`,
          `Phone: ${params.artistPhone}`,
          params.projectNotes ? `Notes: ${params.projectNotes}` : null
        ]
          .filter(Boolean)
          .join("\n"),
        start: {
          dateTime: params.startAt.toISOString(),
          timeZone: timezone
        },
        end: {
          dateTime: params.endAt.toISOString(),
          timeZone: timezone
        }
      }
    });

    return response.data.id ?? null;
  } catch (error) {
    console.error("[GoogleCalendar] Failed to create event:", error);
    return null;
  }
}

export async function updateCalendarEvent(params: {
  eventId: string;
  startAt: Date;
  endAt: Date;
}) {
  const client = getCalendarClient();
  if (!client || !params.eventId) return;

  try {
    const timezone = getStudioTimezone();
    await client.calendar.events.patch({
      calendarId: client.calendarId,
      eventId: params.eventId,
      requestBody: {
        start: {
          dateTime: params.startAt.toISOString(),
          timeZone: timezone
        },
        end: {
          dateTime: params.endAt.toISOString(),
          timeZone: timezone
        }
      }
    });
  } catch (error) {
    console.error("[GoogleCalendar] Failed to update event:", error);
  }
}

export async function deleteCalendarEvent(eventId: string | null | undefined) {
  const client = getCalendarClient();
  if (!client || !eventId) return;

  try {
    await client.calendar.events.delete({
      calendarId: client.calendarId,
      eventId
    });
  } catch (error) {
    console.error("[GoogleCalendar] Failed to delete event:", error);
  }
}
