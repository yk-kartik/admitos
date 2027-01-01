import type { ReactNode } from "react";
import { noIndexMetadata } from "@/lib/site-metadata";

export const metadata = noIndexMetadata("AdmitOS Wallet", "Private wallet and payment workspace for signed-in AdmitOS users.");

export default function MoneyLayout({ children }: { children: ReactNode }) {
  return children;
}
