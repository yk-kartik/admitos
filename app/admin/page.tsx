import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminInbox } from "@/components/admin-inbox";
import { AdminPricingEditor } from "@/components/admin-pricing-editor";
import { getAdminGate } from "@/lib/admin-2fa";
import { getDatabase } from "@/db/client";
import { institutionCatalogue, institutionCatalogueSync } from "@/db/schema";
import { count, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const gate = await getAdminGate(await headers());
  if (gate.status === "unauthenticated") redirect("/sign-in?returnTo=%2Fadmin");
  if (gate.status === "forbidden") notFound();
  if (gate.status === "unavailable") return <div className="p-8">Admin access is temporarily unavailable.</div>;
  if (gate.role !== "admin") notFound();
  if (!gate.verified) redirect("/admin/verify");

  let catalogueState: { initialized: boolean; completed: boolean; importedCount: number; totalCount: number; lastSyncedAt: Date | null } | null = null;
  let storedInstitutionCount: number | null = null;
  try {
    const database = getDatabase();
    if (database) {
      const [state] = await database.select().from(institutionCatalogueSync)
        .where(eq(institutionCatalogueSync.id, "openalex-education")).limit(1);
      const [stored] = await database.select({ value: count() }).from(institutionCatalogue);
      if (state) catalogueState = state;
      storedInstitutionCount = Number(stored?.value ?? 0);
    }
  } catch {
    catalogueState = null;
    storedInstitutionCount = null;
  }

  return (
    <>
      <section className="mx-auto mb-6 w-full max-w-6xl rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        <h1 className="text-lg font-semibold">Institution catalogue sync</h1>
        {storedInstitutionCount !== null ? (
          <div className="mt-3 grid gap-1">
            <strong className="text-2xl">{storedInstitutionCount.toLocaleString()} institutions stored</strong>
            <small className="text-slate-600 dark:text-slate-300">Actual records currently retained in the AdmitOS institution catalogue.</small>
          </div>
        ) : <p className="mt-3 text-sm">Stored catalogue count is currently unavailable.</p>}
        {catalogueState ? (
          <div className="mt-4 grid gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
            <p>{catalogueState.completed ? "Latest OpenAlex refresh pass complete" : catalogueState.initialized ? "Refreshing the existing catalogue" : "Initial catalogue import in progress"}</p>
            <strong>{catalogueState.importedCount.toLocaleString()} / {catalogueState.totalCount.toLocaleString()} records scanned in this refresh</strong>
            <progress
              className="h-2 w-full"
              max={catalogueState.totalCount || 1}
              value={Math.min(catalogueState.importedCount, catalogueState.totalCount || 1)}
            />
            <small className="text-slate-600 dark:text-slate-300">
              Refresh progress restarts after a complete source pass. Existing institution records are upserted and retained; this counter is not the stored catalogue total.
            </small>
            <small>{catalogueState.lastSyncedAt ? "Last sync: " + catalogueState.lastSyncedAt.toLocaleString() : "Waiting for first sync"}</small>
          </div>
        ) : <p className="mt-3 text-sm">Catalogue sync status is currently unavailable.</p>}
      </section>
      <div className="mx-auto mb-6 w-full max-w-6xl"><AdminPricingEditor /></div>
      <AdminInbox adminEmail={gate.user.email} />
    </>
  );
}
