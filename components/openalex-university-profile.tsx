"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import UniversityProfile from "@/components/university/UniversityProfile";
import type { University, Field, PhotoField, Fact } from "@/components/university/types";

type Institution = {
  id: string; name: string; website: string | null; imageUrl: string | null; imageThumbnailUrl: string | null; countryCode: string | null;
  city: string | null; region: string | null; country: string | null;
  type: string; worksCount: number | null; updatedAt: string | null;
};
type ProfileEvidence = { title: string; snippet: string; sourceUrl: string; capturedAt: string; verificationStatus: "unverified"; sections?: Array<{ topic: string; title: string; snippet: string; sourceUrl: string }> };
type GlobalCourse = { title: string; sourceUrl: string; description: string | null; qualification: string | null; duration: string | null; studyLevel: string; };

function slugify(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function normalizeInstitutionId(value: string) {
  return value.replace(/^https:\/\/openalex\.org\//i, "").toUpperCase();
}

function toField(value: string | null, sourceUrl: string | null): Field {
  return { value, sourceUrl, verifiedAt: null, verificationStatus: value ? "unverified" : "missing-source" };
}

function emptyPhoto(): PhotoField {
  return { ...toField(null, null), alt: null, licenseName: null, credit: null };
}

function toProfile(institution: Institution, slug: string, evidence: ProfileEvidence | null, globalCourses: GlobalCourse[]): University {
  const source = institution.id;
  const logo = institution.imageThumbnailUrl || institution.imageUrl || (institution.website
    ? "https://www.google.com/s2/favicons?domain_url=" + encodeURIComponent(institution.website) + "&sz=256"
    : null);
  const facts: Fact[] = [
    { label: "Country", data: toField(institution.country, source) },
    { label: "City", data: toField(institution.city, source) },
    { label: "Region", data: toField(institution.region, source) },
    { label: "Directory classification", data: toField(institution.type === "education" ? "Education institution (OpenAlex classification)" : institution.type, source) },
    { label: "Research works indexed", data: toField(institution.worksCount === null ? null : institution.worksCount.toLocaleString(), source) },
    { label: "OpenAlex record updated", data: toField(institution.updatedAt, source) },
  ];
  if (evidence) facts.push({ label: "Official-source homepage research (unverified)", data: toField(evidence.snippet, evidence.sourceUrl) });
  const evidenceFacts = (topics: string[]) => (evidence?.sections ?? []).filter((item) => topics.includes(item.topic)).map((item) => ({ label: "Official-source research · " + item.title, data: toField(item.snippet, item.sourceUrl) }));
  facts.push(...evidenceFacts(["courses"]));
  const officialWebsiteFact: Fact = {
    label: "Official website",
    data: {
      ...toField(institution.website ? "Open the official university website." : null, institution.website),
      verificationStatus: institution.website ? "unverified" : "missing-source",
    },
  };
  const section = (id: string, title: string, sectionFacts: Fact[] = []) => ({
    id, title, photo: emptyPhoto(), facts: sectionFacts,
  });
  return {
    slug,
    name: toField(institution.name, source),
    tagline: toField([institution.city, institution.country].filter(Boolean).length ? `Institution directory record · ${[institution.city, institution.country].filter(Boolean).join(", ")}` : "Institution directory record in the AdmitOS global catalogue.", source),
    website: toField(institution.website, institution.website),
    applyUrl: toField(null, null),
    heroPhoto: emptyPhoto(),
    logo: toField(logo, source),
    courses: { photo: emptyPhoto(), items: globalCourses.map((course) => ({
      name: course.title,
      officialUrl: toField(course.sourceUrl, course.sourceUrl),
      facts: [
        { label: "Study level", data: toField(course.studyLevel === "other" ? "Not classified from the official listing" : course.studyLevel === "undergraduate" ? "Undergraduate" : "Postgraduate", course.sourceUrl) },
        { label: "Qualification", data: toField(course.qualification, course.sourceUrl) },
        { label: "Duration", data: toField(course.duration, course.sourceUrl) },
        { label: "Description", data: toField(course.description, course.sourceUrl) },
      ].filter((item) => item.data.value !== null),
    })) },
    overview: { ...section("overview", "Overview"), facts },
    admissions: section("admissions", "Admissions", [officialWebsiteFact, ...evidenceFacts(["admissions"])]),
    fees: section("fees", "Fees & funding", [officialWebsiteFact, ...evidenceFacts(["fees", "scholarships"])]),
    rankings: section("rankings", "Rankings", evidenceFacts(["rankings"])),
    campus: section("campus", "Campus", [
      ...evidenceFacts(["campus"]),
      officialWebsiteFact,
    ]),
    gallery: [],
  };
}

export function OpenAlexUniversityProfile({ slug, institutionId }: { slug: string; institutionId?: string | null }) {
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [evidence, setEvidence] = useState<ProfileEvidence | null>(null);
  const [globalCourses, setGlobalCourses] = useState<GlobalCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setInstitution(null);
    setEvidence(null);
    setGlobalCourses([]);
    async function load() {
      try {
        const query = slug.replace(/-/g, " ");
        const params = institutionId
          ? new URLSearchParams({ id: institutionId })
          : new URLSearchParams({ q: query, limit: "100", cursor: "*" });
        const response = await fetch("/api/universities/search?" + params.toString(), { cache: "no-store", signal: controller.signal });
        const payload = await response.json() as { data?: Institution[]; error?: string };
        if (!response.ok) throw new Error(payload.error ?? "University directory is unavailable.");
        const expectedId = institutionId ? normalizeInstitutionId(institutionId) : null;
        const match = (payload.data ?? []).find((item) =>
          slugify(item.name) === slug &&
          (!expectedId || normalizeInstitutionId(item.id) === expectedId)
        );
        if (!match) throw new Error("The requested university name and directory record do not match. Please return to the directory and open the correct profile.");
        setEvidence(null);
        setGlobalCourses([]);
        setInstitution(match);
        void fetch("/api/universities/global-courses?id=" + encodeURIComponent(match.id), { cache: "no-store", signal: controller.signal })
          .then(async (courseResponse) => courseResponse.ok ? await courseResponse.json() as { data?: GlobalCourse[] } : null)
          .then((coursePayload) => {
            if (!controller.signal.aborted) setGlobalCourses(Array.isArray(coursePayload?.data) ? coursePayload.data : []);
          })
          .catch((caught) => {
            if (!controller.signal.aborted && !(caught instanceof Error && caught.name === "AbortError")) setGlobalCourses([]);
          });
        void fetch("/api/universities/profile-evidence?id=" + encodeURIComponent(match.id), { cache: "no-store", signal: controller.signal })
          .then(async (evidenceResponse) => evidenceResponse.ok ? await evidenceResponse.json() as { data?: ProfileEvidence | null } : null)
          .then((evidencePayload) => {
            if (!controller.signal.aborted) setEvidence(evidencePayload?.data ?? null);
          })
          .catch(() => undefined);
      } catch (caught) {
        if (caught instanceof Error && caught.name === "AbortError") return;
        setError(caught instanceof Error ? caught.message : "Could not load this university profile.");
      } finally {
        setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [slug, institutionId]);

  if (loading) return <main className="workspace-page university-detail"><div className="empty-state" role="status">Loading university profile…</div></main>;
  if (error || !institution) return <main className="workspace-page university-detail">
    <Link className="text-action" href="/universities"><ArrowLeft size={14} aria-hidden="true" /> Back to universities</Link>
    <div className="empty-state" role="alert"><strong>University profile unavailable</strong><span>{error || "No matching institution was found."}</span></div>
  </main>;
  return <UniversityProfile data={toProfile(institution, slug, evidence, globalCourses)} />;
}
