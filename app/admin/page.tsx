import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminInbox } from "@/components/admin-inbox";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const identity = await getAuthenticatedIdentity(await headers());
  if (identity.status !== "authenticated") redirect("/sign-in?callbackURL=%2Fadmin");
  if (!isAdminEmail(identity.user.email)) notFound();

  return <AdminInbox adminEmail={identity.user.email} />;
}
