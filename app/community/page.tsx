import { CommunityWorkspace } from "@/components/hub-workspaces";
import { noIndexMetadata } from "@/lib/site-metadata";

export const metadata = noIndexMetadata("Community", "Connect with students and share questions in the AdmitOS community.");

export default function CommunityPage() {
  return <CommunityWorkspace />;
}
