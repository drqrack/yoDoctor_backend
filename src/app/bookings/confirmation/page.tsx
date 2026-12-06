import { prisma } from "@/lib/prisma";
import { formatUtcInStudioTimezone } from "@/lib/timezone";

export const dynamic = "force-dynamic";

export default async function BookingConfirmationPage({
  searchParams
}: {
  searchParams: { reference?: string };
}) {
  const reference = searchParams.reference?.trim();
  const booking = reference
    ? await prisma.booking.findUnique({
        where: { paymentReference: reference },
        include: { sessionType: true }
      })
    : null;

  if (!booking) {
    return (
      <main style={{ maxWidth: 560, margin: "64px auto", padding: "0 24px" }}>
        <h1 style={{ color: "#c6ff3d" }}>Booking Not Found</h1>
        <p>Check your booking reference and try again.</p>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 560, margin: "64px auto", padding: "0 24px" }}>
      <div
        style={{
          backgroundColor: "#111111",
          border: "1px solid #262626",
          borderRadius: 14,
          padding: 28
        }}
      >
        <span
          style={{
            display: "inline-block",
            border: "1px solid #c6ff3d",
            color: "#c6ff3d",
            fontSize: 11,
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: 999,
            textTransform: "uppercase"
          }}
        >
          {booking.status}
        </span>
        <h1 style={{ marginTop: 16, marginBottom: 8 }}>yo Dr. Booking Status</h1>
        <dl style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 16px" }}>
          <dt style={{ color: "#9ca3af" }}>Reference</dt>
          <dd style={{ margin: 0, fontWeight: 600 }}>{booking.paymentReference}</dd>
          <dt style={{ color: "#9ca3af" }}>Artist</dt>
          <dd style={{ margin: 0, fontWeight: 600 }}>{booking.artistName}</dd>
          <dt style={{ color: "#9ca3af" }}>Session</dt>
          <dd style={{ margin: 0, fontWeight: 600 }}>{booking.sessionType.name}</dd>
          <dt style={{ color: "#9ca3af" }}>Date &amp; Time</dt>
          <dd style={{ margin: 0, fontWeight: 600 }}>
            {formatUtcInStudioTimezone(booking.startAt)}
          </dd>
          <dt style={{ color: "#9ca3af" }}>Deposit Paid</dt>
          <dd style={{ margin: 0, fontWeight: 700, color: "#c6ff3d" }}>
            GHS {booking.depositPaid}
          </dd>
        </dl>
      </div>
    </main>
  );
}
