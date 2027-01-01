import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { GalaxyIntro } from "@/components/galaxy-intro/galaxy-intro";
import { LandingPage } from "@/components/landing-page";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { publicPageMetadata, SITE_URL } from "@/lib/site-metadata";
import { serializeJsonLd } from "@/lib/structured-data";

export const metadata = publicPageMetadata(
  "/",
  "Plan your university journey",
  "Explore universities, scholarships, pathways, and application preparation with AdmitOS.",
);

export default async function HomePage() {
  const requestHeaders = await headers();
  const identity = await getAuthenticatedIdentity(requestHeaders);
  const nonce = requestHeaders.get("x-nonce") ?? undefined;

  if (identity.status === "authenticated") {
    redirect("/dashboard");
  }

  // Replay the intro on every fresh page load; the landing page remains unchanged.
  return (
    <>
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd({
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "AdmitOS",
          url: SITE_URL,
          logo: `${SITE_URL}/favicon.ico`,
        }) }}
      />
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "AdmitOS",
          url: SITE_URL,
          potentialAction: {
            "@type": "SearchAction",
            target: `${SITE_URL}/universities?q={search_term_string}`,
            "query-input": "required name=search_term_string",
          },
        }) }}
      />
      <GalaxyIntro />
      <div className="landing-reveal-target">
        <LandingPage />
      </div>
    </>
  );
}
