import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { institutionCatalogue, institutionCatalogueSync } from "@/db/schema";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ENDPOINT = "https://api.openalex.org/institutions";

type OpenAlexInstitution = {
  id?: string;
  display_name?: string;
  ror?: string | null;
  homepage_url?: string | null;
  country_code?: string | null;
  geo?: { city?: string | null; country?: string | null } | null;
  type?: string | null;
  updated_date?: string | null;
  works_count?: number | null;
};
type OpenAlexResponse = { meta?: { count?: number; next_cursor?: string | null }; results?: OpenAlexInstitution[] };

function response(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function safeHomepage(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function mapInstitution(item: OpenAlexInstitution) {
  if (!item.id || !item.display_name) return null;
  const id = item.id.split("/").pop();
  if (!id || !/^I[0-9]+$/.test(id)) return null;
  return {
    openalex_id: id,
    display_name: item.display_name.trim().slice(0, 500),
    ror: item.ror ?? null,
    homepage_url: safeHomepage(item.homepage_url),
    country_code: item.country_code?.toUpperCase() ?? null,
    country: item.geo?.country ?? null,
    city: item.geo?.city ?? null,
    institution_type: item.type ?? "education",
    works_count: Number.isInteger(item.works_count) ? item.works_count : null,
    openalex_updated_at: item.updated_date ?? null,
    last_synced_at: new Date().toISOString(),
  };
}

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return response({ error: "Catalogue sync is not configured. Set CRON_SECRET in the production environment." }, 503);
  if (request.headers.get("authorization") !== `Bearer ${secret}`) return response({ error: "Unauthorized catalogue sync request." }, 401);

  const database = getDatabase();
  if (!database) return response({ error: "The persistent database is not configured." }, 503);
  const apiKey = process.env.OPENALEX_API_KEY;
  if (!apiKey) return response({ error: "OPENALEX_API_KEY is not configured." }, 503);

  const lockToken = randomUUID();
  let lockAcquired = false;
  try {
    await database.execute(sql`CREATE TABLE IF NOT EXISTS institution_catalogue_sync_lock (
      id integer PRIMARY KEY,
      token text NOT NULL,
      lease_until timestamptz NOT NULL
    )`);
    const lockRows = await database.execute(sql`
      INSERT INTO institution_catalogue_sync_lock (id, token, lease_until)
      VALUES (1, ${lockToken}, now() + interval '120 seconds')
      ON CONFLICT (id) DO UPDATE
      SET token = EXCLUDED.token, lease_until = EXCLUDED.lease_until
      WHERE institution_catalogue_sync_lock.lease_until < now()
      RETURNING id
    `) as unknown as Array<{ id: number }>;
    if (!lockRows.length) return response({ skipped: true, reason: "another OpenAlex sync is already running" }, 202);
    lockAcquired = true;

    const [savedState] = await database.select().from(institutionCatalogueSync)
      .where(eq(institutionCatalogueSync.id, "openalex-education")).limit(1);
    let cursor = savedState?.cursor ?? "*";
    let importedCount = savedState?.importedCount ?? 0;
    let totalCount = savedState?.totalCount ?? 0;
    let completed = savedState?.completed ?? false;
    let initialized = savedState?.initialized ?? false;

    // Begin another refresh pass once the previous full pass has completed.
    if (completed) {
      cursor = "*";
      importedCount = 0;
      totalCount = 0;
      completed = false;
    }

    let pagesProcessed = 0;
    let recordsProcessed = 0;
    for (; pagesProcessed < 5; pagesProcessed += 1) {
      const url = new URL(ENDPOINT);
      url.searchParams.set("filter", "type:education");
      url.searchParams.set("per_page", "100");
      url.searchParams.set("cursor", cursor);
      url.searchParams.set("select", "id,display_name,ror,homepage_url,country_code,geo,type,updated_date,works_count");
      url.searchParams.set("api_key", apiKey);

      const upstream = await fetch(url, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });
      if (!upstream.ok) {
        const retryAfter = upstream.headers.get("retry-after");
        return response({
          error: "OpenAlex catalogue sync could not fetch the next page.",
          upstreamStatus: upstream.status,
          retryAfterSeconds: retryAfter ? Number(retryAfter) || 60 : null,
          pagesProcessed,
          importedCount,
        }, upstream.status === 429 ? 429 : 502);
      }

      const payload = await upstream.json() as OpenAlexResponse;
      totalCount = payload.meta?.count ?? totalCount;
      const rows = (payload.results ?? []).map(mapInstitution)
        .filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (rows.length) {
        await database.execute(sql`
          INSERT INTO institution_catalogue (
            openalex_id, display_name, ror, homepage_url, country_code, country, city,
            institution_type, works_count, openalex_updated_at, last_synced_at, created_at, updated_at
          )
          SELECT x.openalex_id, x.display_name, x.ror, x.homepage_url, x.country_code, x.country, x.city,
            x.institution_type, x.works_count, x.openalex_updated_at, x.last_synced_at, now(), now()
          FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS x(
            openalex_id text, display_name text, ror text, homepage_url text, country_code text,
            country text, city text, institution_type text, works_count integer,
            openalex_updated_at text, last_synced_at timestamptz
          )
          ON CONFLICT (openalex_id) DO UPDATE SET
            display_name = EXCLUDED.display_name,
            ror = EXCLUDED.ror,
            homepage_url = EXCLUDED.homepage_url,
            country_code = EXCLUDED.country_code,
            country = EXCLUDED.country,
            city = EXCLUDED.city,
            institution_type = EXCLUDED.institution_type,
            works_count = EXCLUDED.works_count,
            openalex_updated_at = EXCLUDED.openalex_updated_at,
            last_synced_at = EXCLUDED.last_synced_at,
            updated_at = now()
        `);
      }

      recordsProcessed += rows.length;
      importedCount += rows.length;
      cursor = payload.meta?.next_cursor ?? "";
      if (!cursor) completed = true;

      // Persist the cursor after every successful page so a timeout or upstream
      // failure never forces the next scheduled run to restart the import.
      const pageState = {
        id: "openalex-education",
        cursor: completed ? null : cursor,
        totalCount,
        importedCount,
        completed,
        initialized: initialized || completed,
        lastSyncedAt: new Date(),
        updatedAt: new Date(),
      };
      await database.insert(institutionCatalogueSync).values(pageState).onConflictDoUpdate({
        target: institutionCatalogueSync.id,
        set: {
          cursor: pageState.cursor,
          totalCount: pageState.totalCount,
          importedCount: pageState.importedCount,
          completed: pageState.completed,
          initialized: pageState.initialized,
          lastSyncedAt: pageState.lastSyncedAt,
          updatedAt: pageState.updatedAt,
        },
      });
      if (completed) break;
    }

    const nextState = {
      id: "openalex-education",
      cursor: completed ? null : cursor,
      totalCount,
      importedCount,
      completed,
      initialized: initialized || completed,
      lastSyncedAt: new Date(),
      updatedAt: new Date(),
    };
    await database.insert(institutionCatalogueSync).values(nextState).onConflictDoUpdate({
      target: institutionCatalogueSync.id,
      set: {
        cursor: nextState.cursor,
        totalCount: nextState.totalCount,
        importedCount: nextState.importedCount,
        completed: nextState.completed,
        initialized: nextState.initialized,
        lastSyncedAt: nextState.lastSyncedAt,
        updatedAt: nextState.updatedAt,
      },
    });

    return response({
      data: {
        source: "OpenAlex education institutions",
        pagesProcessed,
        recordsProcessed,
        importedCount,
        totalCount,
        completed,
        catalogueInitialized: initialized || completed,
        nextRunContinuesFromSavedCursor: !completed,
      },
    });
  } catch (error) {
    console.error("[openalex-catalogue-sync] failed", error);
    return response({ error: "Catalogue sync failed before its progress could be saved." }, 503);
  } finally {
    if (lockAcquired) {
      try {
        await database.execute(sql`DELETE FROM institution_catalogue_sync_lock WHERE id = 1 AND token = ${lockToken}`);
      } catch (releaseError) {
        console.error("[openalex-catalogue-sync] lock release failed", releaseError);
      }
    }
  }
}

export function GET(request: Request): Promise<Response> {
  return POST(request);
}
