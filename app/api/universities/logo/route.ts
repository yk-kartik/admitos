import { NextRequest } from "next/server";

export const revalidate = 86400;

function validWebsite(value: string | null): URL | null {
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (!url.hostname || url.hostname === "localhost" || url.hostname.endsWith(".local")) return null;
    if (/^[0-9.]+$/.test(url.hostname) || url.hostname.includes(":")) return null;
    return url;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest): Promise<Response> {
  const website = validWebsite(request.nextUrl.searchParams.get("website"));
  if (!website) return new Response("A valid HTTPS university website is required.", { status: 400 });

  const favicon = new URL("https://www.google.com/s2/favicons/");
  favicon.searchParams.set("domain_url", website.origin);
  favicon.searchParams.set("sz", "256");

  try {
    const response = await fetch(favicon, {
      headers: { Accept: "image/*" },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 86400 },
    });
    const contentType = response.headers.get("content-type") ?? "";
    if (!response.ok || !contentType.startsWith("image/")) {
      return new Response("University logo unavailable.", { status: 404 });
    }
    return new Response(await response.arrayBuffer(), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("University logo unavailable.", { status: 502 });
  }
}
