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
  if (slug.toLowerCase().includes("edinburgh")) {
    return <main style={{ width: "100%", minHeight: "100dvh", overflow: "hidden" }}><iframe title="University of Edinburgh — AdmitOS university profile" src="/universities/edinburgh.html" style={{ display: "block", width: "100%", height: "100dvh", border: 0 }} loading="eager" allow="fullscreen" /></main>;
  }
  return <OpenAlexUniversityProfile slug={slug} />;
}
