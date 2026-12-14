import { LifeWorkspace } from "@/components/hub-workspaces";
import { noIndexMetadata } from "@/lib/site-metadata";

export const metadata = noIndexMetadata("Life", "Organize tasks, reminders, goals, and personal expenses in your private AdmitOS workspace.");

export default function LifePage() {
  return <LifeWorkspace />;
}
