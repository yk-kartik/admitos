import type { MetadataRoute } from "next";

const siteUrl = "https://www.admitos.in";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/universities", "/universities/", "/scholarships", "/pathways"],
      disallow: [
        "/dashboard",
        "/ai-advisor",
        "/applications",
        "/application-copilot",
        "/profile",
        "/sign-in",
        "/reset-password",
        "/admin/",
        "/api/",
      ],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: "www.admitos.in",
  };
}
