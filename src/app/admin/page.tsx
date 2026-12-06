import { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?callbackUrl=/admin");
  }
  if (user.role !== Role.ADMIN) {
    redirect("/");
  }

  return (
    <main style={{ maxWidth: 800, margin: "64px auto", padding: "0 24px" }}>
      <h1 style={{ color: "#c6ff3d" }}>yo Dr. Admin</h1>
      <p>Signed in as {user.email} ({user.role}).</p>
    </main>
  );
}
