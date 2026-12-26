import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminInbox } from "@/components/admin-inbox";
import { AdminPricingEditor } from "@/components/admin-pricing-editor";
import { getAdminGate } from "@/lib/admin-2fa";
import { getDatabase } from "@/db/client";
import { institutionCatalogueSync } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const gate = await getAdminGate(await headers());
  if (gate.status === "unauthenticated") redirect("/sign-in?callbackURL=%2Fadmin");
  if (gate.status === "forbidden") notFound();
  if (gate.status === "unavailable") return <main className="p-8">Admin access is temporarily unavailable.</main>;
  if (gate.role !== "admin") notFound();
  if (!gate.verified) redirect("/admin/verify");
  let catalogueState: { initialized: boolean; completed: boolean; importedCount: number; totalCount: number; lastSyncedAt: Date | null } | null = null;
  try {
    const database = getDatabase();
    if (database) {
      const [state] = await database.select().from(institutionCatalogueSync).where(eq(institutionCatalogueSync.id, "openalex-education")).limit(1);
      if (state) catalogueState = state;
    }
  } catch {
    catalogueState = null;
  }
  return (
    <>
      <main className="mx-auto mb-6 w-full max-w-6xl rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        <h1 className="text-lg font-semibold">Institution catalogue sync</h1>
        {catalogueState ? (
          <div className="mt-3 grid gap-2">
            <p>{catalogueState.completed ? "Initial catalogue import complete" : "Catalogue import in progress"}</p>
            <strong>{catalogueState.importedCount.toLocaleString()} / {catalogueState.totalCount.toLocaleString()} institutions</strong>
            <progress className="h-2 w-full" max={catalogueState.totalCount || 1} value={catalogueState.importedCount} />
            <small>{catalogueState.lastSyncedAt ? "Last sync: " + catalogueState.lastSyncedAt.toLocaleString() : "Waiting for first sync"}</small>
          </div>
        ) : <p className="mt-3 text-sm">Catalogue sync status is currently unavailable.</p>}
      </main>
      <div className="mx-auto mb-6 w-full max-w-6xl"><AdminPricingEditor /></div>
      <AdminInbox adminEmail={gate.user.email} />
    </>
  );
}
