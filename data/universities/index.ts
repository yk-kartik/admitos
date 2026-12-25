import "server-only";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { createPostgresRepositories } from "@/repositories/postgres";
import type { University as StoredUniversity, OfficialSource } from "@/types/domain";
import type { University, Field, PhotoField, Fact } from "@/components/university/types";
import universityOfCambridge from "./university-of-cambridge.json";
import kingSCollegeLondon from "./king-s-college-london.json";
import imperialCollegeLondon from "./imperial-college-london.json";
import universityCollegeLondon from "./university-college-london.json";
import universityOfEdinburgh from "./university-of-edinburgh.json";
import universityOfOxford from "./university-of-oxford.json";
import theUniversityOfManchester from "./the-university-of-manchester.json";
import londonSchoolOfEconomicsAndPoliticalScience from "./london-school-of-economics-and-political-science.json";
import universityOfWarwick from "./university-of-warwick.json";
import universityOfBristol from "./university-of-bristol.json";

const profiles: Record<string, University> = {
  "university-of-cambridge": universityOfCambridge as University,
  "king-s-college-london": kingSCollegeLondon as University,
  "imperial-college-london": imperialCollegeLondon as University,
  "university-college-london": universityCollegeLondon as University,
  "university-of-edinburgh": universityOfEdinburgh as University,
  "university-of-oxford": universityOfOxford as University,
  "the-university-of-manchester": theUniversityOfManchester as University,
  "london-school-of-economics-and-political-science": londonSchoolOfEconomicsAndPoliticalScience as University,
  "university-of-warwick": universityOfWarwick as University,
  "university-of-bristol": universityOfBristol as University,
};

export const universityProfileSlugs = Object.keys(profiles);

function field(value: string | null, source?: OfficialSource): Field {
  return {
    value: source?.verificationStatus === "mock" ? null : value,
    sourceUrl: source?.sourceUrl ?? null,
    verifiedAt: source?.lastVerified ?? null,
    verificationStatus: source?.verificationStatus ?? (value ? "unverified" : "missing-source"),
  };
}

function emptyPhoto(): PhotoField {
  return { ...field(null), alt: null, licenseName: null, credit: null };
}

function fact(label: string, value: string | null, source?: OfficialSource): Fact {
  return { label, data: field(value, source) };
}

function fromStoredUniversity(stored: StoredUniversity): University {
  const source = stored.source;
  const courses = stored.programs.filter((program) => program.source.verificationStatus !== "mock").map((program) => ({
    name: program.name,
    officialUrl: field(program.source.sourceUrl, program.source),
    facts: [
      fact("Credential", program.credential, program.source),
      fact("Field", program.field ?? null, program.source),
      fact("Study mode", program.studyMode, program.source),
      fact("Duration", program.duration, program.source),
      fact("Tuition", program.annualTuition, program.source),
      fact("Language", program.language, program.source),
      fact("Availability", program.availabilityStatus ?? null, program.source),
    ].filter((item) => item.data.value !== null),
  }));

  const admissionFacts = [
    ...stored.requirements.filter((requirement) => requirement.source.verificationStatus !== "mock").map((requirement) => fact(
      requirement.title + (requirement.applicantType ? " (" + requirement.applicantType + ")" : ""),
      requirement.detail,
      requirement.source,
    )),
    ...stored.deadlines.filter((deadline) => deadline.source.verificationStatus !== "mock").map((deadline) => fact(
      deadline.label + " · " + deadline.intake,
      deadline.date ? deadline.date + (deadline.academicYear ? " · " + deadline.academicYear : "") : null,
      deadline.source,
    )),
  ];

  const tuitionFacts = stored.programs
    .filter((program) => program.annualTuition)
    .map((program) => fact(program.name + " tuition", program.annualTuition, program.source));
  const scholarshipFacts = stored.scholarships.filter((scholarship) => scholarship.verificationStatus !== "mock").map((scholarship) => fact(
    scholarship.name,
    [scholarship.amount.display, scholarship.deadline ? "Deadline: " + scholarship.deadline : null, scholarship.summary].filter(Boolean).join(" · "),
    scholarship.officialSource,
  ));

  const contactFacts = stored.contacts.filter((contact) => contact.source.verificationStatus !== "mock").map((contact) => fact(
    contact.department + " · " + contact.contactName,
    [contact.email, contact.phone, contact.contactUrl].filter(Boolean).join(" · ") || null,
    contact.source,
  ));

  const overviewFacts = [
    fact("Country", stored.country, source),
    fact("City", stored.city, source),
    fact("Region", stored.destinationRegion.value, stored.destinationRegion.source),
    fact("Institution type", stored.institutionType, source),
    fact("Overview", stored.overview.value, stored.overview.source),
    fact("Student count", stored.studentCount.value, stored.studentCount.source),
    fact("Study areas", stored.studyAreas.value.length ? stored.studyAreas.value.join(", ") : null, stored.studyAreas.source),
  ].filter((item) => item.data.value !== null);

  const applySource = stored.officialSources.find((item) => item.sourceType === "application-portal");
  return {
    slug: stored.slug,
    name: field(stored.name, source),
    tagline: field(stored.overview.value, stored.overview.source),
    website: field(source.sourceUrl, source),
    applyUrl: field(applySource?.sourceUrl ?? null, applySource),
    heroPhoto: emptyPhoto(),
    courses: { photo: emptyPhoto(), items: courses },
    overview: { id: "overview", title: "Overview", photo: emptyPhoto(), facts: overviewFacts },
    admissions: { id: "admissions", title: "Admissions", photo: emptyPhoto(), facts: admissionFacts },
    fees: { id: "fees", title: "Fees & scholarships", photo: emptyPhoto(), facts: [...tuitionFacts, ...scholarshipFacts] },
    rankings: { id: "rankings", title: "Rankings", photo: emptyPhoto(), facts: [] },
    campus: { id: "campus", title: "Campus & contacts", photo: emptyPhoto(), facts: contactFacts },
    gallery: Array.from({ length: 8 }, (_, index) => ({
      name: "Campus photo " + (index + 1),
      caption: "A licensed and credited image has not yet been added.",
      photo: emptyPhoto(),
    })),
  };
}

function mergeFacts(primary: Fact[], fallback: Fact[]): Fact[] {
  const seen = new Set(primary.map((item) => item.label.toLowerCase()));
  return [...primary, ...fallback.filter((item) => !seen.has(item.label.toLowerCase()))];
}

function mergeSection(primary: University["overview"], fallback: University["overview"]): University["overview"] {
  return {
    ...fallback,
    ...primary,
    photo: primary.photo.value ? primary.photo : fallback.photo,
    facts: mergeFacts(primary.facts, fallback.facts),
  };
}

function mergeWithCurated(stored: University, curated?: University): University {
  if (!curated) return stored;
  return {
    ...curated,
    ...stored,
    name: stored.name.value ? stored.name : curated.name,
    tagline: stored.tagline.value ? stored.tagline : curated.tagline,
    website: stored.website.value ? stored.website : curated.website,
    applyUrl: stored.applyUrl.value ? stored.applyUrl : curated.applyUrl,
    heroPhoto: stored.heroPhoto.value ? stored.heroPhoto : curated.heroPhoto,
    courses: {
      ...curated.courses,
      ...stored.courses,
      photo: stored.courses.photo.value ? stored.courses.photo : curated.courses.photo,
      items: stored.courses.items.length ? stored.courses.items : curated.courses.items,
    },
    overview: mergeSection(stored.overview, curated.overview),
    admissions: mergeSection(stored.admissions, curated.admissions),
    fees: mergeSection(stored.fees, curated.fees),
    rankings: mergeSection(stored.rankings, curated.rankings),
    campus: mergeSection(stored.campus, curated.campus),
    gallery: stored.gallery.some((item) => item.photo.value)
      ? stored.gallery
      : curated.gallery,
  };
}

async function mergeImportedCatalogue(profile: University, slug: string, database: ReturnType<typeof getDatabase>): Promise<University> {
  if (!database) return profile;
  try {
    const rows = await database.execute(sql`
      SELECT title, source_url, description, qualification, duration, study_level, academic_year, metadata, last_seen_at
      FROM university_course_catalogue_records WHERE university_slug = ${slug} ORDER BY study_level, title
    `) as unknown as Array<{ title: string; source_url: string; description: string | null; qualification: string | null; duration: string | null; study_level: string; academic_year: string | null; metadata: { courseCode?: string | null; entryRequirements?: string | null; tuition?: string | null; startDate?: string | null } | null; last_seen_at: Date | string }>;
    const seen = new Set(profile.courses.items.map((course) => course.officialUrl.value?.toLowerCase() || course.name.toLowerCase()));
    const additions = rows.filter((row) => { const key = row.source_url.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).map((row) => ({
      name: row.title,
      officialUrl: { value: row.source_url, sourceUrl: row.source_url, verifiedAt: row.last_seen_at instanceof Date ? row.last_seen_at.toISOString().slice(0, 10) : String(row.last_seen_at).slice(0, 10), verificationStatus: "unverified" as const },
      facts: [
        { label: "Study level", data: { value: row.study_level, sourceUrl: row.source_url, verifiedAt: null, verificationStatus: "unverified" as const } },
        { label: "Qualification", data: { value: row.qualification, sourceUrl: row.source_url, verifiedAt: null, verificationStatus: "unverified" as const } },
        { label: "Duration", data: { value: row.duration, sourceUrl: row.source_url, verifiedAt: null, verificationStatus: "unverified" as const } },
        { label: "Course overview", data: { value: row.description, sourceUrl: row.source_url, verifiedAt: null, verificationStatus: "unverified" as const } },
        { label: "Course code", data: { value: row.metadata?.courseCode ?? null, sourceUrl: row.source_url, verifiedAt: null, verificationStatus: "unverified" as const } },
        { label: "Entry requirements", data: { value: row.metadata?.entryRequirements ?? null, sourceUrl: row.source_url, verifiedAt: null, verificationStatus: "unverified" as const } },
        { label: "Tuition", data: { value: row.metadata?.tuition ?? null, sourceUrl: row.source_url, verifiedAt: null, verificationStatus: "unverified" as const } },
        { label: "Start date", data: { value: row.metadata?.startDate ?? null, sourceUrl: row.source_url, verifiedAt: null, verificationStatus: "unverified" as const } },
        { label: "Academic year", data: { value: row.academic_year, sourceUrl: row.source_url, verifiedAt: null, verificationStatus: "unverified" as const } },
      ].filter((fact) => fact.data.value !== null),
    }));
    return { ...profile, courses: { ...profile.courses, items: [...profile.courses.items, ...additions] } };
  } catch { return profile; }
}

async function mergeCapturedEvidence(profile: University, slug: string, database: ReturnType<typeof getDatabase>): Promise<University> {
  if (!database) return profile;
  try {
    const rows = await database.execute(sql\`
      SELECT e.topic, e.evidence_snippet, e.evidence_reference, s.source_url, s.source_title
      FROM evidence_records e
      INNER JOIN universities u ON u.id = e.university_id
      INNER JOIN official_sources s ON s.source_id = e.source_id
      WHERE u.slug = \${slug} AND e.notes = 'profile-enrichment-crawler-v1'
      ORDER BY e.updated_at DESC
      LIMIT 40
    \`) as unknown as Array<{ topic: string; evidence_snippet: string; evidence_reference: string | null; source_url: string | null; source_title: string }>;
    const additions = (topic: string) => rows.filter((row) => row.topic === topic).map((row) => ({
      label: "Official-source research · " + row.source_title,
      data: {
        value: row.evidence_snippet,
        sourceUrl: row.evidence_reference ?? row.source_url,
        verifiedAt: null,
        verificationStatus: "unverified" as const,
      },
    }));
    return {
      ...profile,
      overview: { ...profile.overview, facts: mergeFacts(profile.overview.facts, additions("overview")) },
      admissions: { ...profile.admissions, facts: mergeFacts(profile.admissions.facts, additions("admissions")) },
      fees: { ...profile.fees, facts: mergeFacts(profile.fees.facts, [...additions("fees"), ...additions("scholarships")]) },
      rankings: { ...profile.rankings, facts: mergeFacts(profile.rankings.facts, additions("rankings")) },
      campus: { ...profile.campus, facts: mergeFacts(profile.campus.facts, additions("campus")) },
    };
  } catch {
    return profile;
  }
}

export async function getUniversityProfile(slug: string): Promise<University | null> {
  let profile: University | null = profiles[slug] ?? null;
  try {
    const database = getDatabase();
    if (database) {
      const repositories = createPostgresRepositories(database);
      const stored = await repositories.universityRepository.getBySlug(slug);
      if (stored && stored.source.verificationStatus !== "mock") profile = mergeWithCurated(fromStoredUniversity(stored), profiles[slug]);
      if (profile) {
        const withCourses = await mergeImportedCatalogue(profile, slug, database);
        return mergeCapturedEvidence(withCourses, slug, database);
      }
    }
  } catch {
    // Keep public university pages available if the optional profile database is temporarily unavailable.
  }
  return profile;
}
