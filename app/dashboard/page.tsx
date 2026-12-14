import { DashboardView } from "@/components/dashboard-view";
import { WorkspaceShortcuts } from "@/components/workspace-shortcuts";
import { noIndexMetadata } from "@/lib/site-metadata";

export const metadata = noIndexMetadata(
  "Dashboard",
  "Your private AdmitOS global student workspace.",
);

export default function DashboardPage() {
  return (
    <>
      <WorkspaceShortcuts />
      <DashboardView />
    </>
  );
}
