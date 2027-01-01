import { NextRequest } from "next/server";

export const revalidate = 86400;

type CommonsImage = {
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    descriptionurl?: string;
    width?: number;
    height?: number;
    mime?: string;
    extmetadata?: Record<string, { value?: string }>;
  }>;
};

function plain(value?: string): string {
  return (value ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

function normalizeWords(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}

function universityAcronym(name: string): string {
  return normalizeWords(name).split(" ").filter((token) => !["of", "the", "and", "at", "in", "for"].includes(token)).map((token) => token[0]).join("");
}
function matchesUniversity(name: string, title: string, categories: string, locationTerms: string): boolean {
  const normalizedName = normalizeWords(name);
  const normalizedTitle = normalizeWords(title);
  const normalizedCategories = normalizeWords(categories);
  const acronym = universityAcronym(name);
  const normalizedLocation = normalizeWords(locationTerms);
  const titleAndCategories = normalizedTitle + " " + normalizedCategories;
  if (acronym.length >= 3 && normalizedTitle.split(" ").includes(acronym) && normalizedLocation.split(" ").some((token) => token.length > 2 && titleAndCategories.includes(token))) return true;
  if (normalizedTitle.includes(normalizedName)) return true;
  const tokens = normalizedName.split(" ").filter((token) => !["the", "of", "and", "at", "in", "for", "university", "universities", "college", "colleges", "school", "schools", "institute", "institutes"].includes(token));
  if (!tokens.length) return false;
  const alias = tokens.join(" ") + " university";
  const aliasIndex = normalizedTitle.indexOf(alias);
  if (aliasIndex >= 0) {
    const suffix = normalizedTitle.slice(aliasIndex + alias.length).trim();
    if (/^of\b/.test(suffix)) return false;
    return true;
  }
  const categoryMatch = categories.split("|").some((category) => normalizeWords(category) === normalizedName);
  return tokens.length === 1 ? categoryMatch : categoryMatch || tokens.every((token) => normalizedTitle.split(" ").includes(token));
}

function safeHttpUrl(value?: string): string | null {
  try {
    const url = value ? new URL(value) : null;
    return url && url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest): Promise<Response> {
  const name = (request.nextUrl.searchParams.get("name") ?? "").trim().slice(0, 140);
  const city = (request.nextUrl.searchParams.get("city") ?? "").trim().slice(0, 80);
  const country = (request.nextUrl.searchParams.get("country") ?? "").trim().slice(0, 80);
  const locationTerms = [city, country].filter(Boolean).join(" ");
  if (name.length < 2) return Response.json({ error: "A university name is required." }, { status: 400 });

  const acronym = universityAcronym(name);
  const fourthQuery = acronym.length >= 3
    ? [acronym, locationTerms, "campus"].filter(Boolean).join(" ")
    : [name, locationTerms, "main building"].filter(Boolean).join(" ");
  const queries = [
    name,
    'incategory:"' + name + '"',
    [name, locationTerms, "campus"].filter(Boolean).join(" "),
    fourthQuery,
    [city, country, "university campus"].filter(Boolean).join(" "),
    [city, country, "college building"].filter(Boolean).join(" "),
  ].filter((query) => query.trim().length > 0);

  try {
    const batches = await Promise.all(queries.map(async (query) => {
      const url = new URL("https://commons.wikimedia.org/w/api.php");
      url.searchParams.set("action", "query");
      url.searchParams.set("generator", "search");
      url.searchParams.set("gsrsearch", query);
      url.searchParams.set("gsrnamespace", "6");
      url.searchParams.set("gsrlimit", "50");
      url.searchParams.set("prop", "imageinfo");
      url.searchParams.set("iiprop", "url|size|mime|extmetadata");
      // Ask Commons for a delivery-sized thumbnail instead of downloading multi-megabyte originals.
      url.searchParams.set("iiurlwidth", "1920");
      url.searchParams.set("format", "json");
      url.searchParams.set("origin", "*");
      const response = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "AdmitOS/1.0 (https://admitos.in; support@admitos.in)",
        },
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error(`Wikimedia returned ${response.status}.`);
      const payload = await response.json() as { query?: { pages?: Record<string, CommonsImage> } };
      return Object.values(payload.query?.pages ?? {});
    }));

    const seen = new Set<string>();
    const images = batches.flat().flatMap((page) => {
      const info = page.imageinfo?.[0];
      const imageUrl = safeHttpUrl(info?.thumburl) ?? safeHttpUrl(info?.url);
      const sourceUrl = safeHttpUrl(info?.descriptionurl);
      const width = info?.width ?? 0;
      const height = info?.height ?? 0;
      const mime = info?.mime ?? "";
      const metadata = info?.extmetadata ?? {};
      const licenseName = plain(metadata.LicenseShortName?.value);
      const credit = plain(metadata.Artist?.value || metadata.Credit?.value);
      const title = plain(page.title?.replace(/^File:/, ""));
      const categories = plain(metadata.Categories?.value);
      const campusImage = /\b(campus|university|college|library|building|hall|auditorium|gate|courtyard|quadrangle|quad|architecture|residence|dormitory|classroom|lecture|museum|student.?centre|student.?center)\b/i.test(title + " " + categories);
      const unrelatedSubject = /\b(drone|rocket|prototype|mantis|jellyfish|insect|cat|dog|bird|bottle|actuator|robot|experiment|equipment|specimen|microscope|animal|food|plant|model\s+rocket|lecture\s+series|conference|event|pictured|portrait|visit|ceremony|workshop|speaker)\b/i.test(title);
      const exactUniversityMatch = matchesUniversity(name, title, categories, locationTerms);
      const locationTokens = normalizeWords(locationTerms).split(" ").filter((token) => token.length > 2);
      const locationMatch = locationTokens.some((token) => (normalizeWords(title) + " " + normalizeWords(categories)).split(" ").includes(token));
      if (!imageUrl || !sourceUrl || !title || !mime.startsWith("image/") || width < 800 || height < 450 || !licenseName || !credit || seen.has(imageUrl) || !campusImage || unrelatedSubject || (!exactUniversityMatch && !locationMatch)) return [];
      seen.add(imageUrl);
      return [{
        value: imageUrl,
        sourceUrl,
        alt: title,
        licenseName,
        credit,
        width,
        height,
        caption: width >= 3840 && height >= 2160 ? "4K or higher resolution" : "High-resolution image · " + width + " × " + height,
      }];
    }).sort((a, b) => {
      const a4k = a.width >= 3840 && a.height >= 2160 ? 1 : 0;
      const b4k = b.width >= 3840 && b.height >= 2160 ? 1 : 0;
      return b4k - a4k || b.width - a.width;
    }).slice(0, 12);

    return Response.json({ data: images, source: "Wikimedia Commons", minimumWidth: 800 }, {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
    });
  } catch {
    return Response.json({ error: "Licensed university photography is temporarily unavailable.", data: [] }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
