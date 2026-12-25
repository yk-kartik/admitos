import type { MetadataRoute } from "next";
import { universityProfileSlugs } from "@/data/universities/index";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://admitos.in";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = new URL(siteUrl).origin;
  const paths = [
    "",
    "/universities",
    "/scholarships",
    "/pathways",
    ...universityProfileSlugs.map((slug) => `/universities/${slug}`),
  ];

  return paths.map((path) => ({
    url: `${baseUrl}${path}`,
    lastModified: new Date(),
  }));
}