import { LifeWorkspace } from "@/components/hub-workspaces";
import { noIndexMetadata } from "@/lib/site-metadata";

export const metadata = noIndexMetadata(
  "Personal Life Planner",
  "Organize personal tasks, reminders, goals and expenses in your private AdmitOS workspace.",
);

export default function LifePage() {
  return <LifeWorkspace />;
}
