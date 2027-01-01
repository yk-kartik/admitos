import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { PaymentApprovals } from "@/components/payment-approvals";
import { getAdminGate } from "@/lib/admin-2fa";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment approvals" };

export default async function AdminPaymentsPage() {
  const gate = await getAdminGate(await headers());
  if (gate.status === "unauthenticated") redirect("/sign-in?returnTo=%2Fadmin%2Fpayments");
  if (gate.status === "forbidden") notFound();
  if (gate.status === "unavailable") return <div className="p-8">Admin access is temporarily unavailable.</div>;
  if (gate.role !== "admin") notFound();
  if (!gate.verified) redirect("/admin/verify");
  return <PaymentApprovals adminEmail={gate.user.email} />;
}
