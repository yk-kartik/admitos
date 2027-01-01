import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { CommunityModeration } from "@/components/community-moderation";
import { getAdminGate } from "@/lib/admin-2fa";

export const dynamic = "force-dynamic";

export default async function CommunityModerationPage() {
  const gate = await getAdminGate(await headers());
  if (gate.status === "unauthenticated") redirect("/sign-in?returnTo=%2Fadmin%2Fcommunity");
  if (gate.status === "forbidden") notFound();
  if (gate.status === "unavailable") return <div className="p-8">Admin access is temporarily unavailable.</div>;
  if (!gate.verified) redirect("/admin/verify");
  return <CommunityModeration />;
}
