import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminInbox } from "@/components/admin-inbox";
import { getAdminGate } from "@/lib/admin-2fa";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const gate = await getAdminGate(await headers());
  if (gate.status === "unauthenticated") redirect("/sign-in?callbackURL=%2Fadmin");
  if (gate.status === "forbidden") notFound();
  if (gate.status === "unavailable") return <main className="p-8">Admin access is temporarily unavailable.</main>;
  if (!gate.verified) redirect("/admin/verify");
  return <AdminInbox adminEmail={gate.user.email} />;
}
