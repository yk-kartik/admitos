import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const OPENALEX_ENDPOINT = "https://api.openalex.org/institutions";
const FIELDS = "id,display_name,ror,homepage_url,country_code,geo,type,updated_date,works_count";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function GET(request: NextRequest): Promise<Response> {
  const search = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  const country = (request.nextUrl.searchParams.get("country") ?? "").trim().toUpperCase();
  const cursor = request.nextUrl.searchParams.get("cursor") ?? "*";
  const perPage = Math.min(100, Math.max(10, Number(request.nextUrl.searchParams.get("limit") ?? 50) || 50));

  if (country && !/^[A-Z]{2}$/.test(country)) {
    return json({ error: "Country must be a two-letter ISO country code." }, 400);
  }
  if (cursor.length > 2048 || /[\u0000-\u001f]/.test(cursor)) {
    return json({ error: "Invalid pagination cursor." }, 400);
  }

  const filters = ["type:education"];
  if (country) filters.push(`country_code:${country.toLowerCase()}`);

  const url = new URL(OPENALEX_ENDPOINT);
  url.searchParams.set("filter", filters.join(","));
  url.searchParams.set("per_page", String(perPage));
  url.searchParams.set("cursor", cursor);
  url.searchParams.set("select", FIELDS);
  url.searchParams.set("mailto", "support@admitos.in");
  if (search) url.searchParams.set("search", search);

  const apiKey = process.env.OPENALEX_API_KEY;
  if (apiKey) url.searchParams.set("api_key", apiKey);

  try {
    const upstream = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!upstream.ok) {
      if (upstream.status === 401 || upstream.status === 403) {
        return json({
          error: "OpenAlex pagination needs an activated API key. Add OPENALEX_API_KEY to the server environment to unlock the full paginated education-institution catalogue.",
          code: "OPENALEX_KEY_REQUIRED",
        }, 503);
      }
      return json({ error: "The university catalogue is temporarily unavailable.", code: "CATALOGUE_UPSTREAM_ERROR" }, 502);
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
      }>;
    };

    const institutions = (payload.results ?? []).flatMap((item) => {
      if (!item.id || !item.display_name) return [];
      let website: string | null = null;
      try {
        const candidate = item.homepage_url ? new URL(item.homepage_url) : null;
        if (candidate && (candidate.protocol === "https:" || candidate.protocol === "http:")) website = candidate.toString();
      } catch {
        website = null;
      }
      return [{
        id: item.id,
        name: item.display_name,
        ror: item.ror ?? null,
        website,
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
    return json({ error: "Could not reach the live university catalogue. Please try again.", code: "CATALOGUE_UNAVAILABLE" }, 503);
  }
}
