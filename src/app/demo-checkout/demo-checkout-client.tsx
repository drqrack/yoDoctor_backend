"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function DemoCheckoutClient({
  reference,
  status
}: {
  reference: string;
  status: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState<"SUCCESS" | "CANCEL" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSimulate(outcome: "SUCCESS" | "CANCEL") {
    setLoading(outcome);
    setError(null);
    try {
      const response = await fetch("/api/demo/paystack/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, outcome })
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error?.message || "Failed to process demo payment.");
        setLoading(null);
        return;
      }
      router.push(data.redirectUrl || `/bookings/confirmation?reference=${reference}`);
    } catch {
      setError("Network error while simulating payment.");
      setLoading(null);
    }
  }

  const isPending = status === "PENDING_PAYMENT";

  return (
    <div style={{ marginTop: 24 }}>
      {error && (
        <p style={{ color: "#f87171", marginBottom: 16, fontSize: 14 }}>{error}</p>
      )}
      {isPending ? (
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            disabled={loading !== null}
            onClick={() => handleSimulate("SUCCESS")}
            style={{
              backgroundColor: "#c6ff3d",
              color: "#0a0a0a",
              border: "none",
              borderRadius: 8,
              padding: "12px 20px",
              fontWeight: 700,
              cursor: loading ? "wait" : "pointer"
            }}
          >
            {loading === "SUCCESS" ? "Confirming..." : "Simulate Successful Deposit"}
          </button>
          <button
            type="button"
            disabled={loading !== null}
            onClick={() => handleSimulate("CANCEL")}
            style={{
              backgroundColor: "transparent",
              color: "#e5e7eb",
              border: "1px solid #3f3f46",
              borderRadius: 8,
              padding: "12px 20px",
              fontWeight: 600,
              cursor: loading ? "wait" : "pointer"
            }}
          >
            {loading === "CANCEL" ? "Cancelling..." : "Cancel Payment Hold"}
          </button>
        </div>
      ) : (
        <a
          href={`/bookings/confirmation?reference=${encodeURIComponent(reference)}`}
          style={{
            display: "inline-block",
            backgroundColor: "#c6ff3d",
            color: "#0a0a0a",
            textDecoration: "none",
            borderRadius: 8,
            padding: "12px 20px",
            fontWeight: 700
          }}
        >
          View Booking Status
        </a>
      )}
    </div>
  );
}
