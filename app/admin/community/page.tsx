import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { CommunityModeration } from "@/components/community-moderation";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function CommunityModerationPage() {
  const identity = await getAuthenticatedIdentity(await headers());
  if (identity.status !== "authenticated") redirect("/sign-in?callbackURL=%2Fadmin%2Fcommunity");
  if (!isAdminEmail(identity.user.email)) notFound();
  return <CommunityModeration />;
}
