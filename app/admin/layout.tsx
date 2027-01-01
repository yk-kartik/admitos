import type { ReactNode } from "react";
import { noIndexMetadata } from "@/lib/site-metadata";

export const metadata = noIndexMetadata("Admin", "Private AdmitOS administration workspace.");

export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
