import { NextRequest } from "next/server";
import { and, asc, count, eq, ilike, not, notInArray, sql, type SQL } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { institutionCatalogue, institutionCatalogueSync } from "@/db/schema";

export const dynamic = "force-dynamic";
export const revalidate = 300;

const OPENALEX_ENDPOINT = "https://api.openalex.org/institutions";
const FIELDS = "id,display_name,ror,homepage_url,image_url,image_thumbnail_url,country_code,geo,type,updated_date,works_count";
const KNOWN_NON_EDUCATION_OPENALEX_IDS = ["I144588462", "I4210118430"] as const;

const FIELD_TERMS: Record<string, string[]> = {
  "computer-engineering": ["computer science", "computing", "software engineering", "computer engineering", "information technology", "artificial intelligence", "data science", "cybersecurity", "engineering"],
  "medicine-health": ["medicine", "medical", "nursing", "dentistry", "pharmacy", "public health", "physiotherapy", "biomedical", "health sciences"],
  "business-economics": ["business", "economics", "finance", "accounting", "management", "marketing"],
  "arts-humanities": ["arts", "humanities", "history", "literature", "languages", "philosophy", "media", "music"],
  "natural-sciences": ["physics", "chemistry", "biology", "mathematics", "environmental science", "geology", "astronomy"],
  "law-policy": ["law", "legal", "public policy", "politics", "international relations", "governance"],
  "education": ["education", "teaching", "pedagogy"],
  "architecture-built-environment": ["architecture", "urban planning", "construction", "built environment", "landscape architecture"],
};

function safeImageUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch { return null; }
}

async function loadInstitutionImages(ids: string[], apiKey?: string): Promise<Map<string, { imageUrl: string | null; imageThumbnailUrl: string | null }>> {
  const images = new Map<string, { imageUrl: string | null; imageThumbnailUrl: string | null }>();
  const uniqueIds = [...new Set(ids)].filter((id) => /^I\\d+$/.test(id)).slice(0, 50);
  if (!uniqueIds.length) return images;
  const url = new URL(OPENALEX_ENDPOINT);
  url.searchParams.set("filter", "ids.openalex:" + uniqueIds.join("|"));
  url.searchParams.set("per_page", String(uniqueIds.length));
  url.searchParams.set("select", "id,image_url,image_thumbnail_url");
  url.searchParams.set("mailto", "support@admitos.in");
  if (apiKey) url.searchParams.set("api_key", apiKey);
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, next: { revalidate: 86400 }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) return images;
    const payload = await response.json() as { results?: Array<{ id?: string; image_url?: string | null; image_thumbnail_url?: string | null }> };
    for (const item of payload.results ?? []) {
      const id = item.id?.split("/").pop();
      if (id) images.set(id, { imageUrl: safeImageUrl(item.image_url), imageThumbnailUrl: safeImageUrl(item.image_thumbnail_url) });
    }
  } catch { /* Image enrichment is optional; the directory remains available. */ }
  return images;
}

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600", ...headers },
  });
}

export async function GET(request: NextRequest): Promise<Response> {
  const search = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  const searchTerm = search.toLowerCase() === "mit" ? "Massachusetts Institute of Technology" : search;
  const country = (request.nextUrl.searchParams.get("country") ?? "").trim().toUpperCase();
  const field = (request.nextUrl.searchParams.get("field") ?? "").trim();
  if (field && !Object.hasOwn(FIELD_TERMS, field)) {
    return json({ error: "Choose a valid field of study." }, 400, { "Cache-Control": "no-store" });
  }
  const cursor = request.nextUrl.searchParams.get("cursor") ?? "*";
  const perPage = Math.min(100, Math.max(10, Number(request.nextUrl.searchParams.get("limit") ?? 50) || 50));
  const apiKey = process.env.OPENALEX_API_KEY;
  const openAlexIdInput = (request.nextUrl.searchParams.get("id") ?? "").trim();
  const openAlexPrefix = "https://openalex.org/";
  const openAlexId = openAlexIdInput.startsWith(openAlexPrefix)
    ? openAlexIdInput.slice(openAlexPrefix.length)
    : openAlexIdInput;
  if (openAlexIdInput && !/^I\d+$/i.test(openAlexId)) {
    return json({ error: "A valid OpenAlex institution ID is required." }, 400, { "Cache-Control": "no-store" });
  }
  if (openAlexId) {
    const directUrl = new URL(OPENALEX_ENDPOINT + "/" + openAlexId);
    directUrl.searchParams.set("select", FIELDS);
    directUrl.searchParams.set("mailto", "support@admitos.in");
    if (apiKey) directUrl.searchParams.set("api_key", apiKey);
    try {
      const upstream = await fetch(directUrl, {
        headers: { Accept: "application/json" },
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(12_000),
      });
      if (upstream.status === 404) return json({ data: [], total: 0, nextCursor: null, source: "OpenAlex institution record" }, 404);
      if (!upstream.ok) return json({ error: "The requested university record is temporarily unavailable.", code: "INSTITUTION_LOOKUP_FAILED" }, 502, { "Cache-Control": "no-store" });
      const item = await upstream.json() as {
        id?: string; display_name?: string; ror?: string | null; homepage_url?: string | null;
        country_code?: string | null; geo?: { city?: string | null; region?: string | null; country?: string | null } | null;
        type?: string | null; updated_date?: string | null; works_count?: number | null; image_url?: string | null; image_thumbnail_url?: string | null;
      };
      const directId = item.id?.split("/").pop() ?? "";
      if (!item.id || !item.display_name || item.type !== "education" ||
          KNOWN_NON_EDUCATION_OPENALEX_IDS.includes(directId as typeof KNOWN_NON_EDUCATION_OPENALEX_IDS[number]) ||
          /faurecia/i.test(item.display_name)) {
        return json({ data: [], total: 0, nextCursor: null, source: "OpenAlex institution record" }, 404);
      }
      let website: string | null = null;
      try {
        const candidate = item.homepage_url ? new URL(item.homepage_url) : null;
        if (candidate && (candidate.protocol === "https:" || candidate.protocol === "http:")) website = candidate.toString();
      } catch { website = null; }
      return json({
        data: [{
          id: item.id, name: item.display_name, ror: item.ror ?? null, website, imageUrl: safeImageUrl(item.image_url), imageThumbnailUrl: safeImageUrl(item.image_thumbnail_url),
          countryCode: item.country_code ?? null, city: item.geo?.city ?? null,
          region: item.geo?.region ?? null, country: item.geo?.country ?? null,
          type: item.type ?? "education", worksCount: item.works_count ?? null,
          updatedAt: item.updated_date ?? null, source: "OpenAlex institution record",
        }],
        total: 1, nextCursor: null, source: "OpenAlex institution record", hasApiKey: Boolean(apiKey),
      });
    } catch {
      return json({ error: "Could not reach the requested university record.", code: "INSTITUTION_LOOKUP_UNAVAILABLE" }, 503, { "Cache-Control": "no-store" });
    }
  }


  if (country && !/^[A-Z]{2}$/.test(country)) {
    return json({ error: "Country must be a two-letter ISO country code." }, 400, { "Cache-Control": "no-store" });
  }
  if (cursor.length > 2048 || /[\u0000-\u001f]/.test(cursor)) {
    return json({ error: "Invalid pagination cursor." }, 400, { "Cache-Control": "no-store" });
  }

  let database: ReturnType<typeof getDatabase> = null;
  try { database = getDatabase(); } catch { database = null; }


  // Once the initial import is complete, serve directory searches from PostgreSQL.
  // During the initial import or if the DB is unavailable, use the live OpenAlex API.
  if (database) {
    try {
      const [syncState] = await database.select().from(institutionCatalogueSync)
        .where(eq(institutionCatalogueSync.id, "openalex-education")).limit(1);

      if (syncState?.initialized) {
        // ROR/OpenAlex currently misclassify these known commercial organizations as education.
        // Exclude them from the student-facing university directory until source classification is corrected.
        const conditions: SQL[] = [
          eq(institutionCatalogue.institutionType, "education"),
          notInArray(institutionCatalogue.openalexId, [...KNOWN_NON_EDUCATION_OPENALEX_IDS]),
          not(ilike(institutionCatalogue.displayName, "%Faurecia%")),
        ];
        if (searchTerm) conditions.push(ilike(institutionCatalogue.displayName, "%" + searchTerm + "%"));
        if (country) conditions.push(eq(institutionCatalogue.countryCode, country));
        if (field) {
          const terms = FIELD_TERMS[field];
          const titleMatches = terms.map((term) => sql`c.title ILIKE ${"%" + term + "%"}`);
          conditions.push(sql`EXISTS (
            SELECT 1
            FROM institution_course_catalogue_records c
            WHERE c.institution_key = ${institutionCatalogue.openalexId}
              AND (${sql.join(titleMatches, sql` OR `)})
          )`);
        }
        const where = conditions.length ? and(...conditions) : undefined;
        const [countRow] = await database.select({ value: count() }).from(institutionCatalogue).where(where);
        const total = Number(countRow?.value ?? 0);
        const offsetMatch = cursor.match(/^db:(\d+)$/);
        const offset = cursor === "*" ? 0 : offsetMatch ? Math.min(Number(offsetMatch[1]), total) : 0;
        const rows = await database.select().from(institutionCatalogue)
          .where(where)
          .orderBy(asc(institutionCatalogue.displayName))
          .limit(perPage)
          .offset(offset);
        const imageMap = await loadInstitutionImages(rows.map((item) => item.openalexId), apiKey);
        const data = rows.map((item) => ({
          id: "https://openalex.org/" + item.openalexId,
          name: item.displayName,
          ror: item.ror,
          website: item.homepageUrl,
          imageUrl: imageMap.get(item.openalexId)?.imageUrl ?? null,
          imageThumbnailUrl: imageMap.get(item.openalexId)?.imageThumbnailUrl ?? null,
          countryCode: item.countryCode,
          city: item.city,
          region: null,
          country: item.country,
          type: item.institutionType,
          worksCount: item.worksCount,
          updatedAt: item.openalexUpdatedAt,
          source: "Persistent OpenAlex institution catalogue",
        }));
        const nextOffset = offset + rows.length;
        return json({
          data,
          total,
          nextCursor: nextOffset < total ? "db:" + nextOffset : null,
          source: "Persistent OpenAlex institution registry (education category; based on ROR)",
          hasApiKey: Boolean(apiKey),
        });
      }
    } catch {
      // Keep the live source available if the persistent catalogue has not been migrated.
    }
  }

  if (field) {
    return json({
      error: "Field filters are temporarily unavailable while the verified course catalogue is being prepared. Please try again shortly.",
      code: "FIELD_FILTER_DATA_UNAVAILABLE",
    }, 503, { "Cache-Control": "no-store" });
  }

  const filters = ["type:education"];
  if (country) filters.push("country_code:" + country.toLowerCase());
  const url = new URL(OPENALEX_ENDPOINT);
  url.searchParams.set("filter", filters.join(","));
  url.searchParams.set("per_page", String(perPage));
  url.searchParams.set("cursor", cursor);
  url.searchParams.set("select", FIELDS);
  url.searchParams.set("mailto", "support@admitos.in");
  if (searchTerm) url.searchParams.set("search", searchTerm);
  if (apiKey) url.searchParams.set("api_key", apiKey);

  try {
    const upstream = await fetch(url, {
      headers: { Accept: "application/json" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(12_000),
    });

    if (!upstream.ok) {
      if (upstream.status === 401) return json({
        error: "OpenAlex rejected the API key or this page needs an activated key. Check the key, email verification, and Vercel variable.",
        code: "OPENALEX_KEY_INVALID_OR_NOT_ACTIVATED",
      }, 503, { "Cache-Control": "no-store" });
      if (upstream.status === 403) return json({
        error: "OpenAlex denied this request. The key may not be activated or the account may not have access.",
        code: "OPENALEX_ACCESS_DENIED",
      }, 503, { "Cache-Control": "no-store" });
      if (upstream.status === 429) {
        const retryAfter = upstream.headers.get("retry-after") ?? "60";
        return json({
          error: "OpenAlex rate limit or daily API budget reached. Please wait and try again.",
          code: "OPENALEX_RATE_LIMITED",
          retryAfterSeconds: Number(retryAfter) || 60,
        }, 429, { "Cache-Control": "no-store", "Retry-After": retryAfter });
      }
      return json({ error: "The university catalogue is temporarily unavailable.", code: "CATALOGUE_UPSTREAM_ERROR" }, 502, { "Cache-Control": "no-store" });
    }

    const payload = await upstream.json() as {
      meta?: { count?: number; next_cursor?: string | null };
      results?: Array<{
        id?: string;
        display_name?: string;
        ror?: string | null;
        homepage_url?: string | null;
        country_code?: string | null;
        geo?: { city?: string | null; region?: string | null; country?: string | null } | null;
        type?: string | null;
        updated_date?: string | null;
        works_count?: number | null;
        image_url?: string | null;
        image_thumbnail_url?: string | null;
      }>;
    };

    const institutions = (payload.results ?? []).flatMap((item) => {
      const institutionId = item.id?.split("/").pop() ?? "";
      if (!item.id || !item.display_name || item.type !== "education" ||
          KNOWN_NON_EDUCATION_OPENALEX_IDS.includes(institutionId as typeof KNOWN_NON_EDUCATION_OPENALEX_IDS[number]) ||
          /faurecia/i.test(item.display_name)) return [];
      let website: string | null = null;
      try {
        const candidate = item.homepage_url ? new URL(item.homepage_url) : null;
        if (candidate && (candidate.protocol === "https:" || candidate.protocol === "http:")) website = candidate.toString();
      } catch { website = null; }
      return [{
        id: item.id,
        name: item.display_name,
        ror: item.ror ?? null,
        website,
        imageUrl: safeImageUrl(item.image_url),
        imageThumbnailUrl: safeImageUrl(item.image_thumbnail_url),
        countryCode: item.country_code ?? null,
        city: item.geo?.city ?? null,
        region: item.geo?.region ?? null,
        country: item.geo?.country ?? null,
        type: item.type ?? "education",
        worksCount: item.works_count ?? null,
        updatedAt: item.updated_date ?? null,
        source: "OpenAlex / ROR",
      }];
    });

    return json({
      data: institutions,
      total: payload.meta?.count ?? null,
      nextCursor: payload.meta?.next_cursor ?? null,
      source: "OpenAlex institution registry (education category; based on ROR)",
      hasApiKey: Boolean(apiKey),
    });
  } catch {
    return json({ error: "Could not reach the live university catalogue. Please try again.", code: "CATALOGUE_UNAVAILABLE" }, 503, { "Cache-Control": "no-store" });
  }
}
