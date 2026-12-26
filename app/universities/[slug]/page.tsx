import { OpenAlexUniversityProfile } from "@/components/openalex-university-profile";
import UniversityProfile from "@/components/university/UniversityProfile";
import type { University } from "@/components/university/types";
import { getUniversityProfile, universityProfileSlugs } from "@/data/universities/index";
import { publicPageMetadata } from "@/lib/site-metadata";

export const dynamicParams = true;

export async function generateStaticParams() {
  return universityProfileSlugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const profile = await getUniversityProfile(slug);
  const title = profile?.name.value ?? slug.split("-").filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
  return publicPageMetadata(
    `/universities/${slug}`,
    title || "University",
    `Explore ${title || "this university"} courses, admissions, fees and campus information in AdmitOS.`,
  );
}

export default async function UniversityProfilePage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ id?: string | string[] }>;
}) {
  const { slug } = await params;
  const { id } = searchParams ? await searchParams : {};
  const institutionId = Array.isArray(id) ? id[0] ?? null : id ?? null;
  const profile = await getUniversityProfile(slug);
  // A directory URL carries an OpenAlex ID. Honour that identity even when its
  // slug happens to match one of the curated profile slugs.
  if (institutionId) return <OpenAlexUniversityProfile key={slug + ":" + institutionId} slug={slug} institutionId={institutionId} />;
  if (profile) return <UniversityProfile key={slug} data={profile as University} />;
  return <OpenAlexUniversityProfile key={slug} slug={slug} />;
}
