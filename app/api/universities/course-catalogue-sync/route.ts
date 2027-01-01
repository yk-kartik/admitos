import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getConfiguredAcademicYear, verifyCronBearer } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PARSER_VERSION = 10;

type Level = "undergraduate" | "postgraduate";
type Entry = { slug: string; name: string; level: Level; url: string; host: string; seedUrls?: string[] };
type Candidate = { url: string; title: string; description: string | null; qualification: string | null; duration: string | null; courseCode: string | null; entryRequirements: string | null; tuition: string | null; startDate: string | null };

const entries: Entry[] = [
  { slug: "university-of-cambridge", name: "University of Cambridge", level: "undergraduate", url: "https://www.undergraduate.study.cam.ac.uk/courses", host: "undergraduate.study.cam.ac.uk" },
  { slug: "university-of-cambridge", name: "University of Cambridge", level: "postgraduate", url: "https://www.postgraduate.study.cam.ac.uk/courses", host: "postgraduate.study.cam.ac.uk" },
  { slug: "king-s-college-london", name: "King's College London", level: "undergraduate", url: "https://www.kcl.ac.uk/study/undergraduate/courses", host: "kcl.ac.uk" },
  { slug: "king-s-college-london", name: "King's College London", level: "postgraduate", url: "https://www.kcl.ac.uk/study/postgraduate-taught/courses", host: "kcl.ac.uk" },
  { slug: "imperial-college-london", name: "Imperial College London", level: "undergraduate", url: "https://www.imperial.ac.uk/study/courses/?courseType=Undergraduate&keywords=", host: "imperial.ac.uk", seedUrls: ["https://www.imperial.ac.uk/robots.txt"] },
  { slug: "imperial-college-london", name: "Imperial College London", level: "postgraduate", url: "https://www.imperial.ac.uk/study/courses/?courseType=Postgraduate&keywords=", host: "imperial.ac.uk", seedUrls: ["https://www.imperial.ac.uk/robots.txt"] },
  { slug: "university-college-london", name: "University College London", level: "undergraduate", url: "https://www.ucl.ac.uk/prospective-students/undergraduate/degrees", host: "ucl.ac.uk", seedUrls: ["https://www.ucl.ac.uk/robots.txt"] },
  { slug: "university-college-london", name: "University College London", level: "postgraduate", url: "https://www.ucl.ac.uk/prospective-students/graduate/taught-degrees", host: "ucl.ac.uk", seedUrls: ["https://www.ucl.ac.uk/robots.txt"] },
  { slug: "university-of-edinburgh", name: "University of Edinburgh", level: "undergraduate", url: "https://study.ed.ac.uk/programmes/undergraduate-a-z", host: "study.ed.ac.uk" },
  { slug: "university-of-edinburgh", name: "University of Edinburgh", level: "postgraduate", url: "https://study.ed.ac.uk/programmes/postgraduate-taught-a-z", host: "study.ed.ac.uk" },
  { slug: "university-of-oxford", name: "University of Oxford", level: "undergraduate", url: "https://www.ox.ac.uk/admissions/undergraduate/courses/undergraduate-course-listing-a-z", host: "ox.ac.uk", seedUrls: ["https://www.ox.ac.uk/robots.txt"] },
  { slug: "university-of-oxford", name: "University of Oxford", level: "postgraduate", url: "https://www.ox.ac.uk/admissions/graduate/courses", host: "ox.ac.uk", seedUrls: ["https://www.ox.ac.uk/robots.txt"] },
  { slug: "the-university-of-manchester", name: "University of Manchester", level: "undergraduate", url: "https://www.manchester.ac.uk/study/undergraduate/courses/2027/basic/", host: "manchester.ac.uk" },
  { slug: "the-university-of-manchester", name: "University of Manchester", level: "postgraduate", url: "https://www.manchester.ac.uk/study/masters/courses/list/basic/", host: "manchester.ac.uk" },
  { slug: "london-school-of-economics-and-political-science", name: "London School of Economics", level: "undergraduate", url: "https://www.lse.ac.uk/programmes/search-courses?f.Study+Type%7Ctype=Undergraduate", host: "lse.ac.uk" },
  { slug: "london-school-of-economics-and-political-science", name: "London School of Economics", level: "postgraduate", url: "https://www.lse.ac.uk/programmes/search-courses?f.Study+Type%7Ctype=Graduate+taught", host: "lse.ac.uk" },
  { slug: "university-of-warwick", name: "University of Warwick", level: "undergraduate", url: "https://warwick.ac.uk/study/undergraduate/courses/", host: "warwick.ac.uk", seedUrls: ["https://warwick.ac.uk/robots.txt"] },
  { slug: "university-of-warwick", name: "University of Warwick", level: "postgraduate", url: "https://warwick.ac.uk/study/postgraduate/courses/", host: "warwick.ac.uk", seedUrls: ["https://warwick.ac.uk/robots.txt"] },
  { slug: "university-of-bristol", name: "University of Bristol", level: "undergraduate", url: "https://www.bristol.ac.uk/study/undergraduate/subjects/", host: "bristol.ac.uk" },
  { slug: "university-of-bristol", name: "University of Bristol", level: "postgraduate", url: "https://www.bristol.ac.uk/study/postgraduate/search/?page=1", host: "bristol.ac.uk" },
];

const reply = (data: unknown, status = 200) => Response.json(data, {
  status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});
const decode = (s: string) => s
  .replace(/&amp;/gi, "&").replace(/&#x2F;/gi, "/").replace(/&#39;|&apos;/gi, "'")
  .replace(/&quot;/gi, '"').replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
  .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
  .replace(/&#x([\da-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)));
const clean = (s: string) => decode(s
  .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
  .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
  .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
  .replace(/<[^>]+>/g, " "))
  .replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim();
const qualificationRe = /\b(BAEcon|BA|BSc|BEng|MEng|MA|MSc|MSt|PGDip|PGCert|LLB|LLM|PhD|DPhil|MBBS|MBChB|BNurs|MSci|MRes|MBA|MPhil|MPH|MMath|MPhys|MChem|MInf|MEarthSci|BFA|BVSc|CertHE|iBSc)\b(?:\s*\([^)]{1,45}\))?/i;
const durationRe = /\b(?:\d\s*(?:-|to)\s*\d|\d)\s*years?\b/i;
const excludedTitle = /^(courses?|degree programmes?(?: by subject)?|degree programs?(?: by subject)?|undergraduate courses?|postgraduate courses?|undergraduate degree programmes? by subject|study|course finder|degree finder|search|events?|open days?|how to apply|applying .+|department directory|part-time study(?: at .+)?|postgraduate qualifications|undergraduate qualifications|a-z of degree programmes?|which course is right for you|research areas|course comparison|compare courses|find your course|course search)$/i;
const excludedText = /\b(events?|open days?|how to apply|application process|student life|fees and funding|department directory|part-time study|graduate prospects|how to choose|teaching and supervisions|research areas|course comparison|compare courses)\b/i;

function safeUrl(raw: string, base: string): string | null {
  try {
    const u = new URL(decode(raw), base);
    const host = new URL(base).hostname.replace(/^www\./, "");
    const target = u.hostname.replace(/^www\./, "");
    if (u.protocol !== "https:" || !(target === host || target.endsWith("." + host))) return null;
    if (/\.(pdf|png|jpe?g|gif|svg|zip|docx?|xlsx?)$/i.test(u.pathname)) return null;
    u.hash = "";
    for (const key of [...u.searchParams.keys()]) {
      if (!["action", "code", "courseType", "keywords", "page", "pageIndex", "query", "year", "studyType", "studyLevel", "f.Study Type|type"].includes(key)) u.searchParams.delete(key);
    }
    return u.toString();
  } catch { return null; }
}

function isDetailUrl(raw: string, entry: Entry): boolean {
  try {
    const u = new URL(raw);
    const p = u.pathname.toLowerCase().replace(/\/+$/, "");
    if (/\/(compare|research-areas|subjects?|events?|open-days?|apply|applying|admissions?|fees?|funding|scholarships?|student-life|about|contact|search|departments?|qualifications?|departments|course-finder)$/i.test(p)) return false;
    if (entry.slug === "university-of-cambridge") {
      return entry.level === "postgraduate"
        ? /\/courses\/directory\/[^/]+$/i.test(p)
        : /\/courses\/(?!search$|$)[^/]+$/i.test(p);
    }
    if (entry.slug === "university-of-edinburgh") {
      return entry.level === "undergraduate"
        ? /\/programmes\/undergraduate\/\d+-.+$/i.test(p)
        : /\/programmes\/postgraduate-taught\/[^/]+$/i.test(p);
    }
    if (entry.slug === "king-s-college-london") {
      return entry.level === "undergraduate"
        ? /\/study\/undergraduate\/courses\/[^/]+$/i.test(p)
        : /\/study\/postgraduate-taught\/courses\/[^/]+$/i.test(p);
    }
    if (entry.slug === "university-college-london") {
      return entry.level === "undergraduate"
        ? /\/prospective-students\/undergraduate\/degrees\/[^/]+$/i.test(p)
        : /\/prospective-students\/graduate\/taught-degrees\/[^/]+$/i.test(p);
    }
    if (entry.slug === "imperial-college-london") {
      return /\/study\/courses\/(?:undergraduate|postgraduate(?:-taught)?|[^/]+)\/[^/]+$/i.test(p) && !/compare/i.test(p);
    }
    if (entry.slug === "university-of-oxford") {
      return entry.level === "undergraduate"
        ? /\/admissions\/undergraduate\/courses\/(?:[^/]+\/)*[^/]+$/i.test(p)
        : /\/admissions\/graduate\/courses\/(?!$)[^/]+$/i.test(p) && !/^(?:departments|taught-courses|research-courses|open-courses|getting-started)$/i.test(p.split("/").pop() || "");
    }
    if (entry.slug === "the-university-of-manchester") {
      return entry.level === "undergraduate"
        ? /\/study\/undergraduate\/courses\/202\d\/(?:\d+\/)?[^/]+$/i.test(p)
        : /\/study\/masters\/courses\/list\/(?:basic\/)?(?:\d+\/)?[^/]+$/i.test(p);
    }
    if (entry.slug === "london-school-of-economics-and-political-science") {
      return entry.level === "undergraduate"
        ? /\/study-at-lse\/undergraduate\/[^/]+$/i.test(p)
        : /\/study-at-lse\/graduate\/[^/]+$/i.test(p);
    }
    if (entry.slug === "university-of-warwick") {
      return entry.level === "undergraduate"
        ? /\/study\/undergraduate\/courses\/(?:20\d\d\/)?[^/]+$/i.test(p)
        : /\/study\/postgraduate\/courses\/(?:20\d\d\/)?[^/]+$/i.test(p);
    }
    if (entry.slug === "university-of-bristol") {
      return entry.level === "undergraduate"
        ? /\/study\/undergraduate\/202\d\/[^/]+\/[^/]+$/i.test(p)
        : /\/study\/postgraduate\/(?:taught|research)\/[^/]+$/i.test(p);
    }
    return false;
  } catch { return false; }
}

function isListingUrl(raw: string, entry: Entry): boolean {
  try {
    const path = new URL(raw).pathname.toLowerCase().replace(/\/+$/, "");
    return entry.slug === "university-of-bristol"
      && entry.level === "undergraduate"
      && /\/study\/undergraduate\/202\d\/[^/]+$/i.test(path);
  } catch { return false; }
}

function extractChildUrls(html: string, base: string, entry: Entry): string[] {
  const source = html.replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ");
  const found = new Set<string>();
  const sitemapLoc = /<loc>\s*([^<]+?)\s*<\/loc>/gi;
  let sitemapMatch: RegExpExecArray | null;
  while ((sitemapMatch = sitemapLoc.exec(html))) {
    const url = safeUrl(sitemapMatch[1].trim(), base);
    if (url && (isDetailUrl(url, entry) || isListingUrl(url, entry) || /\.xml(?:\.gz)?(?:\?|$)/i.test(new URL(url).pathname))) found.add(url);
  }
  const sitemapLine = /^\s*Sitemap:\s*(https?:\/\/\S+)/gim;
  while ((sitemapMatch = sitemapLine.exec(html))) {
    const url = safeUrl(sitemapMatch[1].trim(), base);
    if (url && /\.xml(?:\.gz)?(?:\?|$)/i.test(new URL(url).pathname)) found.add(url);
  }
  const re = /<a\b([^>]*?)>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    const href = /\b(?:href|data-href|data-url)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(match[1]);
    const raw = href?.[1] || href?.[2] || href?.[3];
    if (!raw) continue;
    const url = safeUrl(raw, base);
    if (url && (isDetailUrl(url, entry) || isListingUrl(url, entry))) found.add(url);
  }
  return [...found];
}

function extractAnchors(html: string, base: string, entry: Entry): Candidate[] {
  const source = html.replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ");
  const found = new Map<string, Candidate>();
  const re = /<a\b([^>]*?)>([\s\S]*?)<\/a\s*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    const attrs = m[1];
    const href = /\b(?:href|data-href|data-url)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(attrs);
    const raw = href?.[1] || href?.[2] || href?.[3];
    if (!raw) continue;
    const url = safeUrl(raw, base);
    if (!url || !isDetailUrl(url, entry)) continue;
    const title = clean(m[2]).replace(/\s+(?:Read more|Find out more|Learn more)$/i, "").trim();
    if (title.length < 4 || title.length > 180 || excludedTitle.test(title) || excludedText.test(title)) continue;
    const context = clean(source.slice(Math.max(0, m.index - 700), Math.min(source.length, re.lastIndex + 1000)));
    const qualification = qualificationRe.exec(title)?.[0] || qualificationRe.exec(context)?.[0] || null;
    const duration = durationRe.exec(context)?.[0] || null;
    const titleIndex = context.indexOf(title);
    const description = titleIndex >= 0 ? context.slice(titleIndex + title.length, titleIndex + title.length + 420).trim() : null;
    const courseCode = /\b(?:UCAS code|course code)\s*:?\s*([A-Z0-9-]{3,14})/i.exec(context)?.[1] || null;
    const entryRequirements = /(?:typical offer|entry requirements)\s*[:：]?\s*([^.!?]{12,260})/i.exec(context)?.[1]?.trim() || null;
    const tuition = /£\s?[\d,]+(?:\s*(?:per year|a year))?/i.exec(context)?.[0] || null;
    const startDate = /start date\s*:?\s*([^,;]{4,70})/i.exec(context)?.[1]?.trim() || null;
    found.set(url, { url, title, description: description || null, qualification, duration, courseCode, entryRequirements, tuition, startDate });
  }
  return [...found.values()];
}

function extractPageMeta(html: string, url: string, entry: Entry): Candidate | null {
  if (url.replace(/\/+$/, "") === entry.url.replace(/\/+$/, "")) return null;
  if (entry.slug === "the-university-of-manchester" && /\/(?:list\/basic|courses\/202\d\/basic)\/?$/i.test(new URL(url).pathname)) return null;
  if (!isDetailUrl(url, entry)) return null;
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  const og = /<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1];
  const title = clean(h1 || og || "");
  if (title.length < 4 || title.length > 180 || excludedTitle.test(title) || excludedText.test(title)) return null;
  const text = clean(html).slice(0, 24000);
  const description = decode(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1] || "");
  const qualification = qualificationRe.exec(title)?.[0] || qualificationRe.exec(text)?.[0] || null;
  const duration = durationRe.exec(text)?.[0] || null;
  // The URL has already passed a university-specific course-detail path check.
  // Do not discard valid course pages merely because a university omits the
  // particular English-language signals understood by this lightweight parser.
  const courseCode = /\b(?:UCAS code|course code)\s*:?\s*([A-Z0-9-]{3,14})/i.exec(text)?.[1] || null;
  const requirementHtml = /<h[1-6]\b[^>]*>\s*Entry requirements\s*<\/h[1-6]>([\s\S]{0,6000}?)(?=<h[1-6]\b|$)/i.exec(html)?.[1] || "";
  const entryRequirements = clean(requirementHtml).slice(0, 900) || /(?:typical offer|entry requirements)\s*[:：]?\s*([^.!?]{12,500})/i.exec(text)?.[1]?.trim() || null;
  const feeIndex = text.search(/international students|overseas students/i);
  const tuition = feeIndex >= 0 ? /£\s?[\d,]+(?:\s*(?:per year|a year))?/i.exec(text.slice(feeIndex, feeIndex + 1200))?.[0] || null : null;
  const startDate = /start date\s*:?\s*([^,;\n]{4,70})/i.exec(text)?.[1]?.trim() || null;
  return { url, title, description: description || null, qualification, duration, courseCode, entryRequirements, tuition, startDate };
}

async function fetchHtml(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml,text/xml,text/plain;q=0.9,*/*;q=0.1",
        "User-Agent": "AdmitOS-CatalogueBot/2.0 (+https://admitos.in)",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok) {
      console.warn("[university-catalogue-sync] source fetch rejected", { url, status: response.status });
      return null;
    }
    if (!/text\/html|application\/xhtml\+xml|text\/plain|application\/xml|text\/xml/i.test(contentType)) {
      console.warn("[university-catalogue-sync] unsupported source content type", { url, contentType });
      return null;
    }
    return (await response.text()).slice(0, 1_500_000);
  } catch (error) {
    console.warn("[university-catalogue-sync] source fetch failed", {
      url,
      reason: error instanceof Error ? error.name : "unknown",
    });
    return null;
  }
}

async function saveCourses(db: NonNullable<ReturnType<typeof getDatabase>>, entry: Entry, courses: Candidate[], academicYear: string) {
  if (!courses.length) return;
  const values = courses.map((course) => sql`(
    ${entry.slug}, ${entry.level}, ${course.url.toLowerCase()}, ${course.title}, ${course.url},
    ${course.description}, ${course.qualification}, ${course.duration}, ${academicYear},
    ${PARSER_VERSION}, ${JSON.stringify({ source: "official-course-catalogue", parserVersion: PARSER_VERSION, courseCode: course.courseCode, entryRequirements: course.entryRequirements, tuition: course.tuition, startDate: course.startDate })}::jsonb, now()
  )`);
  await db.execute(sql`
    INSERT INTO university_course_catalogue_records
      (university_slug, study_level, course_key, title, source_url, description, qualification, duration, academic_year, parser_version, metadata, last_seen_at)
    VALUES ${sql.join(values, sql`, `)}
    ON CONFLICT (university_slug, study_level, course_key) DO UPDATE SET
      title = EXCLUDED.title,
      description = COALESCE(EXCLUDED.description, university_course_catalogue_records.description),
      qualification = COALESCE(EXCLUDED.qualification, university_course_catalogue_records.qualification),
      duration = COALESCE(EXCLUDED.duration, university_course_catalogue_records.duration),
      academic_year = EXCLUDED.academic_year, parser_version = EXCLUDED.parser_version,
      metadata = university_course_catalogue_records.metadata || jsonb_strip_nulls(EXCLUDED.metadata),
      last_seen_at = now(), updated_at = now()
  `);
}

export async function POST(request: Request) {
  const authorized = verifyCronBearer(request);
  if (authorized === null) return reply({ error: "CRON_SECRET is not configured." }, 503);
  if (!authorized) return reply({ error: "Unauthorized." }, 401);
  const db = getDatabase();
  if (!db) return reply({ error: "Persistent database is not configured." }, 503);
  const academicYear = getConfiguredAcademicYear();

  const lockToken = randomUUID();
  let lockAcquired = false;

  try {
    const lockRows = await db.execute(sql`
      INSERT INTO university_course_catalogue_lock (id, token, lease_until)
      VALUES (1, ${lockToken}, now() + interval '3 minutes')
      ON CONFLICT (id) DO UPDATE
      SET token = EXCLUDED.token, lease_until = EXCLUDED.lease_until
      WHERE university_course_catalogue_lock.lease_until < now()
      RETURNING id
    `) as unknown as Array<{ id: number }>;
    if (!lockRows.length) return reply({ skipped: true, reason: "another catalogue sync is already running" }, 202);
    lockAcquired = true;

    await db.execute(sql`
      WITH bumped AS (
        INSERT INTO university_course_catalogue_meta(key, value) VALUES ('parser_version', ${String(PARSER_VERSION)})
        ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value
        WHERE university_course_catalogue_meta.value <> EXCLUDED.value
        RETURNING key
      )
      UPDATE university_course_catalogue_sync
      SET pending_urls = '[]'::jsonb, visited_urls = '[]'::jsonb, complete = false,
          pages_processed = 0, imported_count = 0, last_synced_at = NULL, updated_at = now()
      WHERE EXISTS (SELECT 1 FROM bumped)
    `);

    for (const entry of entries) {
      await db.execute(sql`
        INSERT INTO university_course_catalogue_sync (university_slug, university_name, study_level, pending_urls)
        VALUES (${entry.slug}, ${entry.name}, ${entry.level}, ${JSON.stringify([entry.url, ...(entry.seedUrls || [])])}::jsonb)
        ON CONFLICT (university_slug, study_level) DO UPDATE SET
          university_name = EXCLUDED.university_name,
          pending_urls = CASE
            WHEN university_course_catalogue_sync.complete = true
              AND university_course_catalogue_sync.last_synced_at < now() - interval '20 hours'
              AND COALESCE((university_course_catalogue_sync.failed_url_counts ->> ${entry.url})::int, 0) < 4
              THEN ${JSON.stringify([entry.url, ...(entry.seedUrls || [])])}::jsonb
            WHEN jsonb_array_length(university_course_catalogue_sync.pending_urls) = 0
              AND university_course_catalogue_sync.complete = false
              AND (university_course_catalogue_sync.last_synced_at IS NULL
                OR university_course_catalogue_sync.last_synced_at < now() - interval '15 minutes')
              AND COALESCE((university_course_catalogue_sync.failed_url_counts ->> ${entry.url})::int, 0) < 4
              THEN ${JSON.stringify([entry.url, ...(entry.seedUrls || [])])}::jsonb
            ELSE university_course_catalogue_sync.pending_urls
          END,
          visited_urls = CASE
            WHEN (university_course_catalogue_sync.complete = true
                AND university_course_catalogue_sync.last_synced_at < now() - interval '20 hours')
              OR (university_course_catalogue_sync.complete = false
                AND jsonb_array_length(university_course_catalogue_sync.pending_urls) = 0
                AND university_course_catalogue_sync.last_synced_at < now() - interval '15 minutes')
              THEN '[]'::jsonb
            WHEN university_course_catalogue_sync.last_synced_at IS NULL
              AND jsonb_array_length(university_course_catalogue_sync.pending_urls) = 0
              THEN '[]'::jsonb
            ELSE university_course_catalogue_sync.visited_urls
          END,
          complete = CASE
            WHEN university_course_catalogue_sync.complete = true
              AND university_course_catalogue_sync.last_synced_at < now() - interval '20 hours'
              AND COALESCE((university_course_catalogue_sync.failed_url_counts ->> ${entry.url})::int, 0) < 4
              THEN false
            ELSE university_course_catalogue_sync.complete
          END
      `);
    }

    // Re-seed only when an official catalogue source URL changes. Existing
    // imported course records are deliberately preserved.
    for (const entry of entries) {
      const sourceKey = `source_url:${entry.slug}:${entry.level}`;
      const saved = await db.execute(sql`SELECT value FROM university_course_catalogue_meta WHERE key = ${sourceKey}`) as unknown as Array<{ value: string }>;
      if (saved[0]?.value !== entry.url) {
        await db.execute(sql`
          INSERT INTO university_course_catalogue_meta (key, value)
          VALUES (${sourceKey}, ${entry.url})
          ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
        `);
        await db.execute(sql`
          UPDATE university_course_catalogue_sync
          SET pending_urls = ${JSON.stringify([entry.url, ...(entry.seedUrls || [])])}::jsonb,
              visited_urls = '[]'::jsonb, complete = false,
              failed_url_counts = '{}'::jsonb,
              last_synced_at = NULL, updated_at = now()
          WHERE university_slug = ${entry.slug} AND study_level = ${entry.level}
        `);
      }
    }

    const selected = await db.execute(sql`
      SELECT university_slug, university_name, study_level, pending_urls, visited_urls, failed_url_counts
      FROM university_course_catalogue_sync
      WHERE jsonb_array_length(pending_urls) > 0
      ORDER BY last_synced_at ASC NULLS FIRST, university_name, study_level
      LIMIT 8
    `) as unknown as Array<{
      university_slug: string; university_name: string; study_level: Level;
      pending_urls: string[]; visited_urls: string[]; failed_url_counts: Record<string, number>;
    }>;

    const run: Array<{ university: string; level: Level; pages: number; imported: number; queued: number }> = [];
    await Promise.all(selected.map(async (state) => {
      const entry = entries.find((item) => item.slug === state.university_slug && item.level === state.study_level);
      if (!entry) return;
      const failedUrlCounts = state.failed_url_counts && typeof state.failed_url_counts === "object"
        ? { ...state.failed_url_counts }
        : {};
      const pending = [...(state.pending_urls || [])].filter((url) => (failedUrlCounts[url] ?? 0) < 4);
      const visited = new Set(state.visited_urls || []);
      let pages = 0;
      let imported = 0;

      for (let page = 0; page < 2 && pending.length; page += 1) {
        const url = pending.shift();
        if (!url || visited.has(url)) continue;
        const html = await fetchHtml(url);
        pages += 1;
        if (!html) {
          const consecutiveFailures = (failedUrlCounts[url] ?? 0) + 1;
          failedUrlCounts[url] = consecutiveFailures;
          if (consecutiveFailures < 4) pending.push(url);
          else console.warn("[university-catalogue-sync] quarantined repeatedly failing URL", { slug: entry.slug, level: entry.level });
          break;
        }
        delete failedUrlCounts[url];
        visited.add(url);

        const childUrls = extractChildUrls(html, entry.url, entry);
        for (const childUrl of childUrls) {
          if ((failedUrlCounts[childUrl] ?? 0) < 4 && !visited.has(childUrl) && !pending.includes(childUrl) && pending.length < 1800) pending.push(childUrl);
        }
        const listingCourses = extractAnchors(html, entry.url, entry);
        await saveCourses(db, entry, listingCourses, academicYear);
        imported += listingCourses.length;

        const detail = extractPageMeta(html, url, entry);
        if (detail) {
          await saveCourses(db, entry, [detail], academicYear);
          imported += 1;
        }

        const pagination = /<a\b[^>]*href\s*=\s*["']([^"']*(?:[?&](?:page|pageIndex|cursor|start)=\d+)[^"']*)["'][^>]*>/gi;
        let match: RegExpExecArray | null;
        while ((match = pagination.exec(html))) {
          const next = safeUrl(match[1], entry.url);
            if (next && (failedUrlCounts[next] ?? 0) < 4 && !visited.has(next) && !pending.includes(next) && pending.length < 1800) pending.push(next);
        }
      }

      const total = await db.execute(sql`
        SELECT count(*)::int AS count FROM university_course_catalogue_records
        WHERE university_slug = ${entry.slug} AND study_level = ${entry.level}
      `) as unknown as Array<{ count: number }>;
      const crawlComplete = pending.length === 0 && pages > 0 && (total[0]?.count ?? 0) > 0;
      if (crawlComplete) {
        await db.execute(sql`
          DELETE FROM university_course_catalogue_records
          WHERE university_slug = ${entry.slug} AND study_level = ${entry.level}
            AND parser_version <> ${PARSER_VERSION}
        `);
      }
      const currentTotal = crawlComplete
        ? await db.execute(sql`
            SELECT count(*)::int AS count FROM university_course_catalogue_records
            WHERE university_slug = ${entry.slug} AND study_level = ${entry.level}
          `) as unknown as Array<{ count: number }>
        : total;
      await db.execute(sql`
        UPDATE university_course_catalogue_sync
        SET pending_urls = ${JSON.stringify(pending)}::jsonb,
            visited_urls = ${JSON.stringify([...visited].slice(-6000))}::jsonb,
            failed_url_counts = ${JSON.stringify(failedUrlCounts)}::jsonb,
            complete = ${crawlComplete},
            pages_processed = pages_processed + ${pages},
            imported_count = ${currentTotal[0]?.count ?? 0},
            last_synced_at = now(), updated_at = now()
        WHERE university_slug = ${entry.slug} AND study_level = ${entry.level}
      `);
      console.info("[university-catalogue-sync] source", { university: entry.name, level: entry.level, pages, imported, total: currentTotal[0]?.count ?? 0, queued: pending.length });
      run.push({ university: entry.name, level: entry.level, pages, imported, queued: pending.length });
    }));

    const coverage = await db.execute(sql`
      SELECT university_slug, study_level, imported_count, pages_processed, complete, last_synced_at,
             jsonb_array_length(pending_urls)::int AS queued_urls
      FROM university_course_catalogue_sync
      ORDER BY university_name, study_level
    `);
    return reply({ data: { source: "official university course catalogues", parserVersion: PARSER_VERSION, run, coverage } });
  } catch (error) {
    console.error("[university-catalogue-sync] failed", error);
    return reply({ error: "Catalogue sync failed. Saved crawl progress is preserved for the next run." }, 503);
  } finally {
    if (lockAcquired) {
      try {
        await db.execute(sql`DELETE FROM university_course_catalogue_lock WHERE id = 1 AND token = ${lockToken}`);
      } catch (releaseError) {
        console.error("[university-catalogue-sync] lock release failed", releaseError);
      }
    }
  }
}

export function GET(request: Request) {
  return POST(request);
}
