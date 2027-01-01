import { OpenAlexUniversityProfile } from "@/components/openalex-university-profile";
import UniversityProfile from "@/components/university/UniversityProfile";
import type { University } from "@/components/university/types";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDatabase } from "@/db/client";
import { institutionCatalogue } from "@/db/schema";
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
  if (institutionId) {
    const database = getDatabase();
    const [institution] = database
      ? await database.select({ displayName: institutionCatalogue.displayName })
        .from(institutionCatalogue)
        .where(eq(institutionCatalogue.openalexId, institutionId))
        .limit(1)
      : [];
    const verifiedSlug = institution?.displayName.toLowerCase().normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (!institution || verifiedSlug !== slug) notFound();
    return <OpenAlexUniversityProfile key={slug + ":" + institutionId} slug={slug} institutionId={institutionId} />;
  }
  if (profile) return <UniversityProfile key={slug} data={profile as University} />;
  notFound();
}
