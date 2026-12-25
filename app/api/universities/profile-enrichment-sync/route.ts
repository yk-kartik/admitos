import { createHash } from "node:crypto";
import { asc, eq, isNull } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { evidenceRecords, institutionCatalogue, officialSources, universities, universityResearchReports } from "@/db/schema";
import { getUniversityProfile, universityProfileSlugs } from "@/data/universities/index";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Topic = "overview" | "courses" | "admissions" | "fees" | "scholarships" | "rankings" | "campus";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function topic(path: string): Topic {
  const p = path.toLowerCase();
  if (/scholarship|funding|financial support/.test(p)) return "scholarships";
  if (/fee|tuition|cost/.test(p)) return "fees";
  if (/admission|entry|apply|requirement/.test(p)) return "admissions";
  if (/rank/.test(p)) return "rankings";
  if (/campus|accommodation|student.?life/.test(p)) return "campus";
  if (/course|programme|program/.test(p)) return "courses";
  return "overview";
}

function collect(value: unknown, path = "", out: Map<string, { url: string; topic: Topic }> = new Map()) {
  if (Array.isArray(value)) { for (const item of value) collect(item, path, out); return out; }
  if (!value || typeof value !== "object") return out;
  const row = value as Record<string, unknown>;
  if (typeof row.sourceUrl === "string" && row.sourceUrl.startsWith("https://")) {
    try { const url = new URL(row.sourceUrl).toString(); out.set(url, { url, topic: topic(path) }); } catch { /* ignore invalid */ }
  }
  const context = path + " " + (typeof row.label === "string" ? row.label : "");
  for (const [key, child] of Object.entries(row)) if (key !== "sourceUrl") collect(child, context + "." + key, out);
  return out;
}

function textContent(html: string) {
  const strip = (s: string) => s.replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
  const title = strip(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || "") || "Official university information";
  const desc = strip(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1] || "");
  const headings = [...html.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map(x => strip(x[1])).filter(x => x.length > 3).slice(0, 10);
  const paragraphs = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(x => strip(x[1])).filter(x => x.length > 70).slice(0, 6);
  return { title, snippet: [desc, ...headings, ...paragraphs].filter(Boolean).join("\n").slice(0, 4500) };
}

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return reply({ error: "CRON_SECRET is not configured." }, 503);
  if (request.headers.get("authorization") !== `Bearer ${secret}`) return reply({ error: "Unauthorized." }, 401);
  const db = getDatabase();
  if (!db) return reply({ error: "Database unavailable." }, 503);

  const storedUniversities = await db.select({ slug: universities.slug }).from(universities).limit(5000);
  const allSlugs = [...new Set([...universityProfileSlugs, ...storedUniversities.map((row) => row.slug)])];
  const batchSize = 10;
  const batchStart = (Math.floor(Date.now() / (4 * 60 * 60 * 1000)) * batchSize) % Math.max(allSlugs.length, 1);
  const targetSlugs = Array.from({ length: Math.min(batchSize, allSlugs.length) }, (_, index) => allSlugs[(batchStart + index) % allSlugs.length]);
  const results = await Promise.all(targetSlugs.map(async (slug) => {
    try {
      const profile = await getUniversityProfile(slug);
      if (!profile) return null;
      const base = profile.website.value;
      if (!base) return null;
      const baseHost = new URL(base).hostname.replace(/^www\./, "");
      const sources = [...collect(profile).values()].filter((item) => {
        try {
          const host = new URL(item.url).hostname.replace(/^www\./, "");
          return host === baseHost || host.endsWith("." + baseHost);
        } catch { return false; }
      }).slice(0, 80);
      if (!sources.length) return null;
      const slot = Math.floor(Date.now() / (4 * 60 * 60 * 1000));
      const selected = sources[slot % sources.length];
      const response = await fetch(selected.url, {
        headers: { Accept: "text/html", "User-Agent": "AdmitOS University Research Bot/1.0 (+https://www.admitos.in)" },
        cache: "no-store", redirect: "follow", signal: AbortSignal.timeout(9000),
      });
      if (!response.ok || !/text\/html|application\/xhtml\+xml/i.test(response.headers.get("content-type") || "")) {
        throw new Error("Official page unavailable or not HTML.");
      }
      const finalUrl = new URL(response.url);
      if (finalUrl.hostname !== baseHost && !finalUrl.hostname.endsWith("." + baseHost)) {
        throw new Error("Redirect left official university domain.");
      }
      const page = textContent((await response.text()).slice(0, 1_200_000));
      if (page.snippet.length < 80) throw new Error("Insufficient page text.");
      const [university] = await db.select({ id: universities.id }).from(universities).where(eq(universities.slug, slug)).limit(1);
      if (!university) throw new Error("University missing from persistent university store.");
      const sourceId = "profile-src-" + hash(selected.url).slice(0, 40);
      const evidenceId = "profile-ev-" + hash(slug + "|" + selected.url).slice(0, 40);
      await db.insert(officialSources).values({
        sourceId, sourceUrl: selected.url, sourceTitle: page.title.slice(0, 500),
        sourceType: selected.topic === "scholarships" ? "official-scholarship" : "institutional-page",
        academicYear: "2027/28", lastVerified: null, evidenceReference: selected.url,
        verificationStatus: "unverified", notes: "Automated official-source capture; human verification required.",
      }).onConflictDoUpdate({ target: officialSources.sourceId, set: {
        sourceTitle: page.title.slice(0, 500), evidenceReference: selected.url,
        verificationStatus: "unverified", lastVerified: null, updatedAt: new Date(),
      }});
      await db.insert(evidenceRecords).values({
        id: evidenceId, sourceId, universityId: university.id, topic: selected.topic,
        academicYear: "2027/28", evidenceSnippet: page.snippet, evidenceReference: selected.url,
        isRequired: null, verificationStatus: "unverified", notes: "profile-enrichment-crawler-v1",
      }).onConflictDoUpdate({ target: evidenceRecords.id, set: {
        evidenceSnippet: page.snippet, verificationStatus: "unverified", updatedAt: new Date(),
      }});
      return { slug, status: "captured-unverified", url: selected.url };
    } catch (error) {
      console.warn("[profile-enrichment]", slug, error);
      return { slug, status: "retry" };
    }
  }));
  const pendingInstitutions = await db.select({
    openalexId: institutionCatalogue.openalexId,
    name: institutionCatalogue.displayName,
    country: institutionCatalogue.country,
    homepageUrl: institutionCatalogue.homepageUrl,
  }).from(institutionCatalogue)
    .leftJoin(universityResearchReports, eq(institutionCatalogue.openalexId, universityResearchReports.institutionKey))
    .where(isNull(universityResearchReports.id))
    .orderBy(asc(institutionCatalogue.displayName))
    .limit(10);
  const openAlexResults = await Promise.all(pendingInstitutions.map(async (institution) => {
    try {
      if (!/^I\\d+$/.test(institution.openalexId) || !institution.homepageUrl) return { id: institution.openalexId, status: "skipped" };
      const homepage = new URL(institution.homepageUrl);
      if (homepage.protocol !== "https:") return { id: institution.openalexId, status: "skipped" };
      const response = await fetch(homepage, {
        headers: { Accept: "text/html", "User-Agent": "AdmitOS University Research Bot/1.0 (+https://www.admitos.in)" },
        cache: "no-store", redirect: "follow", signal: AbortSignal.timeout(8000),
      });
      if (!response.ok || !/text\\/html|application\\/xhtml\\+xml/i.test(response.headers.get("content-type") || "")) {
        throw new Error("Official homepage unavailable or not HTML.");
      }
      const finalUrl = new URL(response.url);
      const originalHost = homepage.hostname.replace(/^www\\./, "");
      const finalHost = finalUrl.hostname.replace(/^www\\./, "");
      if (finalHost !== originalHost && !finalHost.endsWith("." + originalHost)) throw new Error("Homepage redirected outside its official domain.");
      const page = textContent((await response.text()).slice(0, 800_000));
      if (page.snippet.length < 80) throw new Error("Insufficient homepage evidence.");
      const report = JSON.stringify({ topic: "overview", title: page.title, snippet: page.snippet, sourceUrl: finalUrl.toString(), verificationStatus: "unverified" });
      const reportId = "openalex-profile-" + hash(institution.openalexId).slice(0, 40);
      await db.insert(universityResearchReports).values({
        id: reportId, institutionKey: institution.openalexId, universityName: institution.name,
        country: institution.country, website: finalUrl.toString(), report,
        citations: [{ title: page.title, url: finalUrl.toString() }],
        searchSuggestions: [], model: "official-source-crawler-v1", generatedAt: new Date(),
      }).onConflictDoUpdate({ target: universityResearchReports.institutionKey, set: {
        universityName: institution.name, country: institution.country, website: finalUrl.toString(),
        report, citations: [{ title: page.title, url: finalUrl.toString() }],
        model: "official-source-crawler-v1", generatedAt: new Date(), updatedAt: new Date(),
      }});
      return { id: institution.openalexId, status: "captured-unverified" };
    } catch (error) {
      console.warn("[profile-enrichment-openalex]", institution.openalexId, error);
      return { id: institution.openalexId, status: "retry" };
    }
  }));
  const completed = results.filter((item): item is NonNullable<typeof item> => Boolean(item));
  const captured = completed.filter((item) => item.status === "captured-unverified").length;
  const failed = completed.length - captured;
  const openAlexCaptured = openAlexResults.filter((item) => item.status === "captured-unverified").length;
  const openAlexFailed = openAlexResults.filter((item) => item.status === "retry").length;
  return reply({ data: {
    processed: completed.length, captured, failed, results: completed,
    openAlexProcessed: openAlexResults.length, openAlexCaptured, openAlexFailed,
    evidenceStatus: "unverified until human review",
    sourcePolicy: "official university domains only",
  } });
}

export function GET(request: Request) { return POST(request); }
