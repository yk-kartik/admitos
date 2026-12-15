import { eq } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { institutionCatalogueSync, officialSources, universities } from "@/db/schema";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ENDPOINT = "https://api.openalex.org/institutions";
const SOURCE_TITLE = "OpenAlex institution registry";

type OpenAlexInstitution = {
  id?: string;
  display_name?: string;
  ror?: string | null;
  homepage_url?: string | null;
  country_code?: string | null;
  geo?: { city?: string | null; country?: string | null } | null;
  type?: string | null;
  updated_date?: string | null;
};

type OpenAlexResponse = {
  meta?: { count?: number; next_cursor?: string | null };
  results?: OpenAlexInstitution[];
};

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
  const sourceId = `openalex-institution-${id}`;
  const homepage = safeHomepage(item.homepage_url);
  const source = {
    sourceId,
    sourceUrl: homepage ?? item.id,
    sourceTitle: SOURCE_TITLE,
    sourceType: "unknown" as const,
    academicYear: null,
    lastVerified: null,
    evidenceReference: item.id,
    verificationStatus: "unverified" as const,
    notes: "Directory metadata from OpenAlex. This record does not verify admissions requirements, deadlines, tuition, scholarships, or application portals.",
  };
  const slug = `openalex-${id.toLowerCase()}`;
  return {
    source,
    university: {
      id,
      slug,
      name: item.display_name.trim().slice(0, 500),
      country: item.geo?.country ?? item.country_code ?? null,
      city: item.geo?.city ?? null,
      website: homepage,
      verificationStatus: "unverified" as const,
      sourceId,
      profileData: {
        destinationRegion: { value: null, source },
        overview: { value: "Global education-institution directory record. Admissions information must be separately researched and verified.", source },
        studentCount: { value: null, source },
        studyAreas: { value: [], source },
        officialSources: [source],
        institutionType: item.type ?? "education",
      },
    },
  };
}

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return response({ error: "Catalogue sync is not configured. Set CRON_SECRET in the production environment." }, 503);
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return response({ error: "Unauthorized catalogue sync request." }, 401);
  }

  const database = getDatabase();
  if (!database) return response({ error: "The persistent database is not configured." }, 503);
  const apiKey = process.env.OPENALEX_API_KEY;
  if (!apiKey) return response({ error: "OPENALEX_API_KEY is not configured." }, 503);

  try {
    const [savedState] = await database.select().from(institutionCatalogueSync)
      .where(eq(institutionCatalogueSync.id, "openalex-education"))
      .limit(1);
    let cursor = savedState?.cursor ?? "*";
    let importedCount = savedState?.importedCount ?? 0;
    let totalCount = savedState?.totalCount ?? 0;
    let completed = savedState?.completed ?? false;

    // Start a fresh refresh cycle after the previous full catalogue pass.
    if (completed) {
      cursor = "*";
      importedCount = 0;
      totalCount = 0;
      completed = false;
    }

    let pagesProcessed = 0;
    let recordsProcessed = 0;
    for (; pagesProcessed < 20; pagesProcessed += 1) {
      const url = new URL(ENDPOINT);
      url.searchParams.set("filter", "type:education");
      url.searchParams.set("per_page", "100");
      url.searchParams.set("cursor", cursor);
      url.searchParams.set("select", "id,display_name,ror,homepage_url,country_code,geo,type,updated_date");
      url.searchParams.set("api_key", apiKey);

      const upstream = await fetch(url, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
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
      const rows = (payload.results ?? []).map(mapInstitution).filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (rows.length) {
        await database.insert(officialSources).values(rows.map((item) => item.source)).onConflictDoUpdate({
          target: officialSources.sourceId,
          set: {
            sourceUrl: rows[0].source.sourceUrl,
            sourceTitle: SOURCE_TITLE,
            sourceType: "unknown",
            verificationStatus: "unverified",
            notes: rows[0].source.notes,
            updatedAt: new Date(),
          },
        });
        await database.insert(universities).values(rows.map((item) => item.university)).onConflictDoUpdate({
          target: universities.id,
          set: {
            slug: rows[0].university.slug,
            name: rows[0].university.name,
            country: rows[0].university.country,
            city: rows[0].university.city,
            website: rows[0].university.website,
            verificationStatus: "unverified",
            sourceId: rows[0].university.sourceId,
            profileData: rows[0].university.profileData,
            updatedAt: new Date(),
          },
        });
      }
      recordsProcessed += rows.length;
      importedCount += rows.length;
      cursor = payload.meta?.next_cursor ?? "";
      if (!cursor) {
        completed = true;
        break;
      }
    }

    const nextState = {
      id: "openalex-education",
      cursor: completed ? null : cursor,
      totalCount,
      importedCount,
      completed,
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
        nextRunContinuesFromSavedCursor: !completed,
      },
    });
  } catch {
    return response({ error: "Catalogue sync failed before its progress could be saved." }, 503);
  }
}
