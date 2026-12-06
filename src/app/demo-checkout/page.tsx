import { getEnv } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { formatUtcInStudioTimezone } from "@/lib/timezone";
import { DemoCheckoutClient } from "./demo-checkout-client";

export const dynamic = "force-dynamic";

export default async function DemoCheckoutPage({
  searchParams
}: {
  searchParams: { reference?: string };
}) {
  const env = getEnv();
  if (!env.PAYSTACK_DEMO_MODE) {
    return (
      <main style={{ maxWidth: 560, margin: "64px auto", padding: "0 24px" }}>
        <h1 style={{ color: "#c6ff3d" }}>Demo Checkout Disabled</h1>
        <p>Set PAYSTACK_DEMO_MODE=&quot;true&quot; in .env to use demo checkout.</p>
      </main>
    );
  }

  const reference = searchParams.reference?.trim();
  if (!reference) {
    return (
      <main style={{ maxWidth: 560, margin: "64px auto", padding: "0 24px" }}>
        <h1 style={{ color: "#c6ff3d" }}>Missing Reference</h1>
        <p>No booking payment reference was provided.</p>
      </main>
    );
  }

  const booking = await prisma.booking.findUnique({
    where: { paymentReference: reference },
    include: { sessionType: true }
  });

  if (!booking) {
    return (
      <main style={{ maxWidth: 560, margin: "64px auto", padding: "0 24px" }}>
        <h1 style={{ color: "#c6ff3d" }}>Booking Not Found</h1>
        <p>No booking found for reference {reference}.</p>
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
          Paystack Demo Checkout
        </span>
        <h1 style={{ marginTop: 16, marginBottom: 8 }}>yo Dr. Studio Deposit</h1>
        <p style={{ color: "#9ca3af", marginTop: 0 }}>
          Simulated payment gateway for local development (no real charge).
        </p>

        <dl style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 16px" }}>
          <dt style={{ color: "#9ca3af" }}>Reference</dt>
          <dd style={{ margin: 0, fontWeight: 600 }}>{booking.paymentReference}</dd>
          <dt style={{ color: "#9ca3af" }}>Artist</dt>
          <dd style={{ margin: 0, fontWeight: 600 }}>{booking.artistName}</dd>
          <dt style={{ color: "#9ca3af" }}>Session</dt>
          <dd style={{ margin: 0, fontWeight: 600 }}>{booking.sessionType.name}</dd>
          <dt style={{ color: "#9ca3af" }}>Time</dt>
          <dd style={{ margin: 0, fontWeight: 600 }}>
            {formatUtcInStudioTimezone(booking.startAt)}
          </dd>
          <dt style={{ color: "#9ca3af" }}>Deposit Due</dt>
          <dd style={{ margin: 0, fontWeight: 700, color: "#c6ff3d" }}>
            GHS {booking.sessionType.depositGHS}
          </dd>
          <dt style={{ color: "#9ca3af" }}>Status</dt>
          <dd style={{ margin: 0, fontWeight: 600 }}>{booking.status}</dd>
        </dl>

        <DemoCheckoutClient reference={booking.paymentReference} status={booking.status} />
      </div>
    </main>
  );
}
