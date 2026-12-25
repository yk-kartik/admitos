import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { evidenceRecords, officialSources, universities } from "@/db/schema";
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
  if (/course|programme|program|degree|academic|catalog/.test(p)) return "courses";
  if (/admission|entry|apply|requirement|prospective|international/.test(p)) return "admissions";
  if (/rank/.test(p)) return "rankings";
  if (/campus|accommodation|student.?life|access|facilit|library|housing|residence/.test(p)) return "campus";
  if (/undergraduate|postgraduate|graduate|study|faculty|department/.test(p)) return "courses";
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



type GlobalInstitution = {
  openalex_id: string;
  display_name: string;
  country: string | null;
  homepage_url: string | null;
  attempt_count: number | null;
};

type CapturedPage = { topic: Topic; title: string; snippet: string; sourceUrl: string };
type GlobalCourseCandidate = { title: string; url: string; description: string | null; qualification: string | null; duration: string | null; studyLevel: "undergraduate" | "postgraduate" | "other" };


async function mapWithConcurrency<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await work(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function officialHostMatches(candidate: string, rootHost: string): boolean {
  const host = candidate.toLowerCase().replace(/^www\./, "");
  const root = rootHost.toLowerCase().replace(/^www\./, "");
  return host === root || host.endsWith("." + root);
}

function discoverOfficialTopicLinks(html: string, baseUrl: string): Array<{ url: string; topic: Topic }> {
  const base = new URL(baseUrl);
  const rootHost = base.hostname.replace(/^www\./, "");
  const byTopic = new Map<Topic, string>();
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    try {
      const url = new URL(match[1], base);
      if (url.protocol !== "https:" || !officialHostMatches(url.hostname, rootHost)) continue;
      if (/\.(pdf|png|jpe?g|gif|svg|zip|docx?|xlsx?)$/i.test(url.pathname)) continue;
      if (url.pathname === base.pathname && !url.search) continue;
      const label = match[2].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
      const topicValue = topic(url.pathname + " " + label);
      if (topicValue === "overview" || byTopic.has(topicValue)) continue;
      url.hash = "";
      byTopic.set(topicValue, url.toString());
    } catch { /* ignore malformed or off-site links */ }
  }
  const priority: Topic[] = ["courses", "admissions", "fees", "scholarships", "rankings", "campus"];
  return priority.filter((item) => byTopic.has(item)).slice(0, 5).map((item) => ({ topic: item, url: byTopic.get(item)! }));
}

async function fetchOfficialPage(url: string, rootHost: string): Promise<{ url: string; html: string; title: string; snippet: string } | null> {
  const response = await fetch(url, {
    headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": "AdmitOS University Research Bot/1.0 (+https://www.admitos.in)" },
    cache: "no-store",
    redirect: "follow",
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok || !/text\/html|application\/xhtml\+xml/i.test(response.headers.get("content-type") || "")) return null;
  const finalUrl = new URL(response.url);
  if (!officialHostMatches(finalUrl.hostname, rootHost)) return null;
  const html = (await response.text()).slice(0, 900_000);
  const page = textContent(html);
  if (page.snippet.length < 60) return null;
  return { url: finalUrl.toString(), html, title: page.title, snippet: page.snippet };
}

function extractCourseCandidates(html: string, baseUrl: string, rootHost: string): GlobalCourseCandidate[] {
  const found = new Map<string, GlobalCourseCandidate>();
  for (const match of html.matchAll(/<a\b([^>]*?)>([\s\S]*?)<\/a\s*>/gi)) {
    try {
      const href = /\b(?:href|data-href|data-url)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(match[1]);
      const raw = href?.[1] || href?.[2] || href?.[3];
      if (!raw) continue;
      const url = new URL(raw, baseUrl);
      if (url.protocol !== "https:" || !officialHostMatches(url.hostname, rootHost)) continue;
      if (/\.(pdf|png|jpe?g|gif|svg|zip|docx?|xlsx?)$/i.test(url.pathname)) continue;
      const title = match[2].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
      if (title.length < 4 || title.length > 180 || /^(apply|apply now|admissions?|fees?|funding|scholarships?|contact|about|read more|learn more|view course|course finder|search)$/i.test(title) || /^(?:all\\s+)?(?:undergraduate|postgraduate|graduate|degree|course|program|programme|study)?\\s*(?:courses?|degrees?|programmes?|programs?|catalog(?:ue)?|finder|list|search)$/i.test(title)) continue;
      const combined = title + " " + url.pathname;
      if (!/(course|programme|program|degree|bachelor|master|undergraduate|postgraduate|graduate|major|study|curriculum)/i.test(combined)) continue;
      if (/(admissions?|apply|fees?|funding|scholarships?|student-life|research|staff|contact|about|news|events?)/i.test(url.pathname)) continue;
      const key = url.toString().toLowerCase();
      if (found.has(key)) continue;
      const matchIndex = match.index ?? 0;
      const context = textContent(html.slice(Math.max(0, matchIndex - 350), Math.min(html.length, matchIndex + match[0].length + 850))).snippet;
      const qualification = /\b(BAEcon|BA|BSc|BEng|MEng|MA|MSc|MSt|PGDip|PGCert|LLB|LLM|PhD|DPhil|MBBS|MBChB|BTech|MTech|MBA|MPhil|MRes|Bachelor|Master|Doctorate)\b/i.exec(title)?.[0] || null;
      const duration = /\b(?:\d\s*(?:-|to)\s*\d|\d)\s*years?\b/i.exec(context)?.[0] || null;
      const levelText = (title + " " + url.pathname).toLowerCase();
      const studyLevel = /undergraduate|undergrad|bachelor|\bbsc\b|\bbeng\b|\bba\b|\bllb\b|mbbs/.test(levelText) ? "undergraduate"
        : /postgraduate|postgrad|graduate|master|\bmsc\b|\bmba\b|\bmphil\b|\bphd\b|dphil|\bllm\b|doctoral/.test(levelText) ? "postgraduate" : "other";
      const description = context.replace(title, "").trim().slice(0, 500) || null;
      found.set(key, { title, url: url.toString(), description, qualification, duration, studyLevel });
      if (found.size >= 120) break;
    } catch { /* ignore malformed course links */ }
  }
  return [...found.values()];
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
  const batchStart = (Math.floor(Date.now() / (2 * 60 * 60 * 1000)) * batchSize) % Math.max(allSlugs.length, 1);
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
      const slot = Math.floor(Date.now() / (2 * 60 * 60 * 1000));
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

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS institution_profile_enrichment (
      institution_key text PRIMARY KEY REFERENCES institution_catalogue(openalex_id) ON DELETE CASCADE,
      status text NOT NULL DEFAULT 'pending',
      attempt_count integer NOT NULL DEFAULT 0,
      next_attempt_at timestamptz,
      last_attempt_at timestamptz,
      data jsonb NOT NULL DEFAULT '{}'::jsonb,
      last_error text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS institution_profile_enrichment_queue_idx
    ON institution_profile_enrichment (status, next_attempt_at, updated_at)
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS institution_course_catalogue_records (
      id bigserial PRIMARY KEY,
      institution_key text NOT NULL REFERENCES institution_catalogue(openalex_id) ON DELETE CASCADE,
      study_level text NOT NULL DEFAULT 'other',
      course_key text NOT NULL,
      title text NOT NULL,
      source_url text NOT NULL,
      description text,
      qualification text,
      duration text,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      last_seen_at timestamptz NOT NULL DEFAULT now(),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (institution_key, course_key)
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS institution_course_catalogue_institution_idx ON institution_course_catalogue_records (institution_key, study_level, title)`);
  const pendingInstitutions = await db.execute(sql`
    SELECT i.openalex_id, i.display_name, i.country, i.homepage_url,
      COALESCE(e.attempt_count, 0)::int AS attempt_count
    FROM institution_catalogue i
    LEFT JOIN institution_profile_enrichment e ON e.institution_key = i.openalex_id
    WHERE e.institution_key IS NULL
      OR (e.status IN ('retry', 'partial', 'missing-source') AND e.next_attempt_at <= now())
      OR (e.status = 'complete' AND e.updated_at < now() - interval '180 days')
    ORDER BY e.updated_at NULLS FIRST, i.display_name ASC
    LIMIT 40
  `) as unknown as GlobalInstitution[];

  const homepageResults = await mapWithConcurrency(pendingInstitutions, 16, async (institution) => {
    const attemptCount = (institution.attempt_count ?? 0) + 1;
    if (!institution.homepage_url) {
      return { institution, attemptCount, status: "missing-source" as const, homepage: null, links: [], error: "No official homepage is recorded in the institution catalogue." };
    }
    try {
      const homepage = new URL(institution.homepage_url);
      if (homepage.protocol !== "https:") homepage.protocol = "https:";
      const rootHost = homepage.hostname.replace(/^www\./, "");
      const page = await fetchOfficialPage(homepage.toString(), rootHost);
      if (!page) throw new Error("Official homepage could not be captured or did not contain enough readable content.");
      const links = discoverOfficialTopicLinks(page.html, page.url);
      return { institution, attemptCount, status: "captured" as const, homepage: page, links, rootHost, error: null };
    } catch (error) {
      return { institution, attemptCount, status: "retry" as const, homepage: null, links: [], error: error instanceof Error ? error.message.slice(0, 500) : "Official homepage fetch failed." };
    }
  });

  const pageTasks = homepageResults.flatMap((item) => item.status === "captured"
    ? item.links.map((link) => ({ institution: item.institution, rootHost: item.rootHost, link }))
    : []);
  const sectionResults = await mapWithConcurrency(pageTasks, 32, async (task) => {
    try {
      const page = await fetchOfficialPage(task.link.url, task.rootHost);
      return page ? { institutionKey: task.institution.openalex_id, topic: task.link.topic, title: page.title, snippet: page.snippet, sourceUrl: page.url, html: task.link.topic === "courses" ? page.html : "", rootHost: task.rootHost } satisfies CapturedPage & { institutionKey: string; html: string; rootHost: string } : null;
    } catch { return null; }
  });

  const coursesByInstitution = new Map<string, GlobalCourseCandidate[]>();
  for (const section of sectionResults) {
    if (!section || section.topic !== "courses") continue;
    const candidates = extractCourseCandidates(section.html, section.sourceUrl, section.rootHost);
    if (candidates.length) coursesByInstitution.set(section.institutionKey, candidates);
  }
  const sectionsByInstitution = new Map<string, CapturedPage[]>();
  for (const section of sectionResults) {
    if (!section) continue;
    const existing = sectionsByInstitution.get(section.institutionKey) ?? [];
    existing.push({ topic: section.topic, title: section.title, snippet: section.snippet, sourceUrl: section.sourceUrl });
    sectionsByInstitution.set(section.institutionKey, existing);
  }

  const openAlexResults = await mapWithConcurrency(homepageResults, 12, async (item) => {
    const { institution, attemptCount } = item;
    const now = new Date();
    try {
    if (item.status === "missing-source") {
      await db.execute(sql`
        INSERT INTO institution_profile_enrichment
          (institution_key, status, attempt_count, next_attempt_at, last_attempt_at, data, last_error, updated_at)
        VALUES (${institution.openalex_id}, 'missing-source', ${attemptCount}, now() + interval '90 days', ${now}, '{}'::jsonb, ${item.error}, now())
        ON CONFLICT (institution_key) DO UPDATE SET status = EXCLUDED.status, attempt_count = EXCLUDED.attempt_count,
          next_attempt_at = EXCLUDED.next_attempt_at, last_attempt_at = EXCLUDED.last_attempt_at,
          last_error = EXCLUDED.last_error, updated_at = now()
      `);
      return { id: institution.openalex_id, status: "missing-source" };
    }
    if (item.status === "retry" || !item.homepage) {
      const delayDays = Math.min(30, 2 ** Math.min(attemptCount, 5));
      await db.execute(sql`
        INSERT INTO institution_profile_enrichment
          (institution_key, status, attempt_count, next_attempt_at, last_attempt_at, data, last_error, updated_at)
        VALUES (${institution.openalex_id}, 'retry', ${attemptCount}, now() + (${delayDays} * interval '1 day'), ${now}, '{}'::jsonb, ${item.error}, now())
        ON CONFLICT (institution_key) DO UPDATE SET status = EXCLUDED.status, attempt_count = EXCLUDED.attempt_count,
          next_attempt_at = EXCLUDED.next_attempt_at, last_attempt_at = EXCLUDED.last_attempt_at,
          last_error = EXCLUDED.last_error, updated_at = now()
      `);
      return { id: institution.openalex_id, status: "retry" };
    }
    const courses = coursesByInstitution.get(institution.openalex_id) ?? [];
    if (courses.length) {
      const values = courses.map((course) => sql`(
        ${institution.openalex_id}, ${course.studyLevel}, ${course.url.toLowerCase()}, ${course.title}, ${course.url},
        ${course.description}, ${course.qualification}, ${course.duration},
        ${JSON.stringify({ source: "official-university-course-listing", verificationStatus: "unverified", extractedAt: now.toISOString() })}::jsonb, now()
      )`);
      await db.execute(sql`
        INSERT INTO institution_course_catalogue_records
          (institution_key, study_level, course_key, title, source_url, description, qualification, duration, metadata, last_seen_at)
        VALUES ${sql.join(values, sql`, `)}
        ON CONFLICT (institution_key, course_key) DO UPDATE SET
          study_level = EXCLUDED.study_level, title = EXCLUDED.title,
          description = COALESCE(EXCLUDED.description, institution_course_catalogue_records.description),
          qualification = COALESCE(EXCLUDED.qualification, institution_course_catalogue_records.qualification),
          duration = COALESCE(EXCLUDED.duration, institution_course_catalogue_records.duration),
          metadata = institution_course_catalogue_records.metadata || EXCLUDED.metadata,
          last_seen_at = now(), updated_at = now()
      `);
    }
    const sections = sectionsByInstitution.get(institution.openalex_id) ?? [];
    const payload = {
      title: item.homepage.title,
      snippet: item.homepage.snippet,
      sourceUrl: item.homepage.url,
      verificationStatus: "unverified",
      sections,
    };
    const status = sections.length >= 2 ? "complete" : "partial";
    const delayDays = status === "complete" ? 180 : 30;
    await db.execute(sql`
      INSERT INTO institution_profile_enrichment
        (institution_key, status, attempt_count, next_attempt_at, last_attempt_at, data, last_error, updated_at)
      VALUES (${institution.openalex_id}, ${status}, ${attemptCount},
        now() + (${delayDays} * interval '1 day'), ${now},
        ${JSON.stringify(payload)}::jsonb, NULL, now())
      ON CONFLICT (institution_key) DO UPDATE SET status = EXCLUDED.status, attempt_count = EXCLUDED.attempt_count,
        next_attempt_at = EXCLUDED.next_attempt_at, last_attempt_at = EXCLUDED.last_attempt_at,
        data = EXCLUDED.data, last_error = NULL, updated_at = now()
    `);
    return { id: institution.openalex_id, status, sections: sections.length, courses: courses.length };
    } catch (error) {
      console.warn("[profile-enrichment] global institution failed", institution.openalex_id, error);
      return { id: institution.openalex_id, status: "retry" };
    }
  });

  const progressRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total_institutions,
      COUNT(e.institution_key)::int AS attempted_institutions,
      COUNT(*) FILTER (WHERE e.status = 'complete')::int AS complete_institutions,
      COUNT(*) FILTER (WHERE e.status = 'partial')::int AS partial_institutions,
      COUNT(*) FILTER (WHERE e.status = 'missing-source')::int AS missing_source_institutions,
      COUNT(*) FILTER (WHERE e.status = 'retry')::int AS retry_institutions,
      (SELECT COUNT(*)::int FROM institution_course_catalogue_records) AS course_records
    FROM institution_catalogue i
    LEFT JOIN institution_profile_enrichment e ON e.institution_key = i.openalex_id
  `) as unknown as Array<Record<string, number | string>>;
  const rawProgress = progressRows[0] ?? {};
  const totalInstitutions = Number(rawProgress.total_institutions ?? 0);
  const globalProgress = {
    totalInstitutions,
    attemptedInstitutions: Number(rawProgress.attempted_institutions ?? 0),
    completeInstitutions: Number(rawProgress.complete_institutions ?? 0),
    partialInstitutions: Number(rawProgress.partial_institutions ?? 0),
    missingSourceInstitutions: Number(rawProgress.missing_source_institutions ?? 0),
    retryInstitutions: Number(rawProgress.retry_institutions ?? 0),
    remainingInstitutions: Math.max(0, totalInstitutions - Number(rawProgress.attempted_institutions ?? 0)),
    courseRecords: Number(rawProgress.course_records ?? 0),
  };
  console.info("[profile-enrichment] global batch completed", globalProgress);
  const completed = results.filter((item): item is NonNullable<typeof item> => Boolean(item));
  const captured = completed.filter((item) => item.status === "captured-unverified").length;
  const failed = completed.length - captured;
  const openAlexCaptured = openAlexResults.filter((item) => item.status === "complete" || item.status === "partial").length;
  const openAlexFailed = openAlexResults.filter((item) => item.status === "retry" || item.status === "missing-source").length;
  const globalCourseRecords = openAlexResults.reduce((total, item) => total + ("courses" in item && typeof item.courses === "number" ? item.courses : 0), 0);
  return reply({ data: {
    processed: completed.length, captured, failed, results: completed,
    openAlexProcessed: openAlexResults.length, openAlexCaptured, openAlexFailed,
    globalBatchSize: 40, globalCourseRecords, globalProgress, globalTopics: ["overview", "courses", "admissions", "fees", "scholarships", "rankings", "campus"],
    evidenceStatus: "unverified until human review",
    sourcePolicy: "official university domains only",
  } });
}

export function GET(request: Request) { return POST(request); }
