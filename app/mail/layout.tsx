import type { ReactNode } from "react";
import { noIndexMetadata } from "@/lib/site-metadata";

export const metadata = noIndexMetadata("AdmitOS Mail", "Private mailbox workspace for signed-in AdmitOS users.");

export default function MailLayout({ children }: { children: ReactNode }) {
  return children;
}
