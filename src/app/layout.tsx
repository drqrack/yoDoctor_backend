import type { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "yo Dr. — Studio Session Booking",
  description: "Book studio sessions with producer Dr. Crack."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ backgroundColor: "#050505", color: "#ffffff", fontFamily: "sans-serif", margin: 0 }}>
        {children}
      </body>
    </html>
  );
}
