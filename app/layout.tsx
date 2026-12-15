import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans";
import { AppShell } from "@/components/app-shell";
import { headers } from "next/headers";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { siteMetadata } from "@/lib/site-metadata";
import "./globals.css";
import "./dark-theme-overrides.css";

export const metadata = siteMetadata;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const identity = await getAuthenticatedIdentity(await headers());
  const initialUser = identity.status === "authenticated" ? identity.user : null;

  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        <AppShell initialUser={initialUser}>{children}</AppShell>
      </body>
    </html>
  );
}
