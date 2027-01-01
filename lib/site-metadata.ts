import type { Metadata } from "next";

export const SITE_URL = "https://www.admitos.in";
const siteUrl = SITE_URL;
const brandTitle = "AdmitOS | Your admissions, in focus";
const brandDescription =
  "A thoughtful workspace for exploring universities, understanding admissions, comparing costs and preparing applications in one place.";
const socialImage = "/opengraph-image";

const socialPreview = {
  images: [
    {
      url: socialImage,
      width: 1200,
      height: 630,
      alt: "AdmitOS — your university journey, in focus",
    },
  ],
};

function searchDescription(description: string): string {
  const clean = description.trim().replace(/\s+/g, " ");
  if (clean.length >= 120) return clean;
  let enhanced = clean + " Compare options and plan your next steps with AdmitOS.";
  if (enhanced.length < 120) {
    enhanced += " Find clear guidance for your next step.";
  }
  return enhanced;
}

export const siteMetadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: brandTitle,
    template: "%s | AdmitOS",
  },
  description: brandDescription,
  applicationName: "AdmitOS",
  icons: { icon: "/favicon.ico" },
  openGraph: {
    type: "website",
    siteName: "AdmitOS",
    title: brandTitle,
    description: brandDescription,
    url: siteUrl,
    ...socialPreview,
  },
  twitter: {
    card: "summary_large_image",
    title: brandTitle,
    description: brandDescription,
    ...socialPreview,
  },
  robots: { index: true, follow: true },
};

export function publicPageMetadata(
  path: string,
  title: string,
  description: string,
): Metadata {
  const optimizedDescription = searchDescription(description);
  return {
    title,
    description: optimizedDescription,
    alternates: { canonical: path },
    openGraph: {
      title: `${title} | AdmitOS`,
      description: optimizedDescription,
      url: path,
      type: "website",
      siteName: "AdmitOS",
      ...socialPreview,
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | AdmitOS`,
      description: optimizedDescription,
      ...socialPreview,
    },
  };
}

export function noIndexMetadata(title: string, description: string): Metadata {
  const optimizedDescription = searchDescription(description);
  return {
    title,
    description: optimizedDescription,
    robots: { index: false, follow: true },
    openGraph: {
      title: `${title} | AdmitOS`,
      description: optimizedDescription,
      type: "website",
      siteName: "AdmitOS",
      ...socialPreview,
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | AdmitOS`,
      description: optimizedDescription,
      ...socialPreview,
    },
  };
}
