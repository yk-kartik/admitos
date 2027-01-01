import type { ReactNode } from "react";
import { noIndexMetadata } from "@/lib/site-metadata";

export const metadata = noIndexMetadata("AdmitOS Agent", "Private AI mail-agent workspace for signed-in AdmitOS users.");

export default function MailAgentLayout({ children }: { children: ReactNode }) {
  return children;
}
