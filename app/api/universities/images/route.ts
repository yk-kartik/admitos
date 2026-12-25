import { NextRequest } from "next/server";

export const revalidate = 86400;

type CommonsImage = {
  title?: string;
  imageinfo?: Array<{
    url?: string;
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

function matchesUniversity(name: string, title: string, categories: string): boolean {
  const normalizedName = normalizeWords(name);
  const normalizedTitle = normalizeWords(title);
  const normalizedCategories = normalizeWords(categories);
  if (categories.split("|").some((category) => normalizeWords(category) === normalizedName) || normalizedTitle.includes(normalizedName)) return true;
  const tokens = normalizedName.split(" ").filter((token) => !["the", "of", "and", "at", "in", "for", "university", "universities", "college", "colleges", "school", "schools", "institute", "institutes"].includes(token));
  if (!tokens.length) return false;
  if (tokens.length === 1) {
    const token = tokens[0];
    if (normalizedTitle.includes("university of " + token)) return true;
    const alias = token + " university";
    const aliasIndex = normalizedTitle.indexOf(alias);
    if (aliasIndex < 0) return false;
    const suffix = normalizedTitle.slice(aliasIndex + alias.length).trim();
    return !/^(of|for) (agriculture|technology|arts|science|medicine|engineering|business|commerce|law|design|management|literature)\b/.test(suffix);
  }
  const alias = tokens.join(" ") + " university";
  const aliasIndex = normalizedTitle.indexOf(alias);
  if (aliasIndex >= 0) {
    const suffix = normalizedTitle.slice(aliasIndex + alias.length).trim();
    if (/^(of|for) (agriculture|technology|arts|science|medicine|engineering|business|commerce|law|design|management|literature)\b/.test(suffix)) return false;
    return true;
  }
  return tokens.every((token) => normalizedTitle.split(" ").includes(token));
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
  if (name.length < 2) return Response.json({ error: "A university name is required." }, { status: 400 });

  const queries = [
    name,
    name + " campus",
    name + " main building",
    name + " library",
  ];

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
      if (!response.ok) return [];
      const payload = await response.json() as { query?: { pages?: Record<string, CommonsImage> } };
      return Object.values(payload.query?.pages ?? {});
    }));

    const seen = new Set<string>();
    const images = batches.flat().flatMap((page) => {
      const info = page.imageinfo?.[0];
      const imageUrl = safeHttpUrl(info?.url);
      const sourceUrl = safeHttpUrl(info?.descriptionurl);
      const width = info?.width ?? 0;
      const height = info?.height ?? 0;
      const mime = info?.mime ?? "";
      const metadata = info?.extmetadata ?? {};
      const licenseName = plain(metadata.LicenseShortName?.value);
      const credit = plain(metadata.Artist?.value || metadata.Credit?.value);
      const title = plain(page.title?.replace(/^File:/, ""));
      const categories = plain(metadata.Categories?.value);
      const campusImage = /\b(campus|library|building|hall|auditorium|gate|courtyard|quadrangle|quad|architecture|residence|dormitory|classroom|lecture|museum|student.?centre|student.?center)\b/i.test(title);
      const unrelatedSubject = /\b(drone|rocket|prototype|mantis|jellyfish|insect|cat|dog|bird|bottle|actuator|robot|experiment|equipment|specimen|microscope|animal|food|plant|model\s+rocket)\b/i.test(title);
      if (!imageUrl || !sourceUrl || !title || !mime.startsWith("image/") || width < 800 || height < 450 || !licenseName || !credit || seen.has(imageUrl) || !campusImage || unrelatedSubject || !matchesUniversity(name, title, categories)) return [];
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
      status: 200,
      headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
    });
  }
}
