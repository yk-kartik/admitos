import { eq, sql } from "drizzle-orm";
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
        const sourcePayload = rows.map(({ source }) => ({
          source_id: source.sourceId,
          source_url: source.sourceUrl,
          source_title: source.sourceTitle,
          source_type: source.sourceType,
          academic_year: source.academicYear,
          last_verified: source.lastVerified,
          evidence_reference: source.evidenceReference,
          verification_status: source.verificationStatus,
          notes: source.notes,
        }));
        await database.execute(sql`
          INSERT INTO official_sources (
            source_id, source_url, source_title, source_type, academic_year,
            last_verified, evidence_reference, verification_status, notes, created_at, updated_at
          )
          SELECT x.source_id, x.source_url, x.source_title, x.source_type::source_type,
            x.academic_year, x.last_verified, x.evidence_reference,
            x.verification_status::verification_status, x.notes, now(), now()
          FROM jsonb_to_recordset(${JSON.stringify(sourcePayload)}::jsonb) AS x(
            source_id text, source_url text, source_title text, source_type text,
            academic_year text, last_verified timestamptz, evidence_reference text,
            verification_status text, notes text
          )
          ON CONFLICT (source_id) DO UPDATE SET
            source_url = EXCLUDED.source_url,
            source_title = EXCLUDED.source_title,
            source_type = EXCLUDED.source_type,
            verification_status = EXCLUDED.verification_status,
            notes = EXCLUDED.notes,
            updated_at = now()
        `);

        const universityPayload = rows.map(({ university }) => ({
          id: university.id,
          slug: university.slug,
          name: university.name,
          country: university.country,
          city: university.city,
          website: university.website,
          verification_status: university.verificationStatus,
          source_id: university.sourceId,
          profile_data: university.profileData,
        }));
        await database.execute(sql`
          INSERT INTO universities (
            id, slug, name, country, city, website, verification_status,
            source_id, profile_data, created_at, updated_at
          )
          SELECT x.id, x.slug, x.name, x.country, x.city, x.website,
            x.verification_status::verification_status, x.source_id, x.profile_data, now(), now()
          FROM jsonb_to_recordset(${JSON.stringify(universityPayload)}::jsonb) AS x(
            id text, slug text, name text, country text, city text, website text,
            verification_status text, source_id text, profile_data jsonb
          )
          ON CONFLICT (id) DO UPDATE SET
            slug = EXCLUDED.slug,
            name = EXCLUDED.name,
            country = EXCLUDED.country,
            city = EXCLUDED.city,
            website = EXCLUDED.website,
            verification_status = EXCLUDED.verification_status,
            source_id = EXCLUDED.source_id,
            profile_data = EXCLUDED.profile_data,
            updated_at = now()
        `);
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

export function GET(request: Request): Promise<Response> {
  return POST(request);
}
