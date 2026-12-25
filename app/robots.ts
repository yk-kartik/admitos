import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://admitos.in";
  const host = new URL(siteUrl).origin;

  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/universities", "/scholarships", "/pathways"],
      disallow: [
        "/dashboard",
        "/ai-advisor",
        "/applications",
        "/application-copilot",
        "/profile",
        "/sign-in",
        "/api/",
      ],
    },
    sitemap: `${host}/sitemap.xml`,
  };
}