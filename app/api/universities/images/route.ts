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
    name + " university campus building",
    name + " university main building",
    name + " university library",
    name + " university auditorium",
    name + " university architecture",
    name + " university campus aerial",
    name + " university courtyard",
    name + " university student centre",
  ];

  try {
    const batches = await Promise.all(queries.map(async (query) => {
      const url = new URL("https://commons.wikimedia.org/w/api.php");
      url.searchParams.set("action", "query");
      url.searchParams.set("generator", "search");
      url.searchParams.set("gsrsearch", query);
      url.searchParams.set("gsrnamespace", "6");
      url.searchParams.set("gsrlimit", "18");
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
      const campusImage = /\\b(campus|university|college|school|faculty|library|building|hall|auditorium|gate|courtyard|quadrangle|quad|architecture|residence|dormitory|classroom|lecture|museum|student.?centre|student.?center)\\b/i.test(title);
      const unrelatedSubject = /\\b(drone|rocket|prototype|mantis|jellyfish|insect|bottle|actuator|robot|experiment|equipment|specimen|microscope|animal|food|plant|model\\s+rocket)\\b/i.test(title);
      if (!imageUrl || !sourceUrl || !title || !mime.startsWith("image/") || width < 800 || height < 450 || !licenseName || !credit || seen.has(imageUrl) || !campusImage || unrelatedSubject) return [];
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
