import { OpenAlexUniversityProfile } from "@/components/openalex-university-profile";
import { publicPageMetadata } from "@/lib/site-metadata";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const title = slug.split("-").filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
  return publicPageMetadata(
    `/universities/${slug}`,
    title || "University",
    `Explore the ${title || "university"} profile and available directory information in AdmitOS.`,
  );
}

export default async function UniversityProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <OpenAlexUniversityProfile slug={slug} />;
}
