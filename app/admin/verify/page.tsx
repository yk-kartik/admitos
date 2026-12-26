import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getAdminGate } from "@/lib/admin-2fa";
import AdminAuthenticator from "@/components/admin-authenticator";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin verification | AdmitOS" };
export default async function AdminVerifyPage() {
  const gate = await getAdminGate(await headers());
  if (gate.status === "unauthenticated") redirect("/sign-in?callbackURL=%2Fadmin%2Fcommunity");
  if (gate.status === "forbidden") notFound();
  if (gate.status === "unavailable") return <main className="mx-auto max-w-md p-8">Admin verification is temporarily unavailable. Please try again later.</main>;
  if (gate.verified) redirect(gate.role === "admin" ? "/admin" : "/admin/community");
  return <AdminAuthenticator configured={gate.configured} redirectTo={gate.role === "admin" ? "/admin" : "/admin/community"} />;
}
