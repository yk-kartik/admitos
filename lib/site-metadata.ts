import type { Metadata } from "next";

const siteUrl = "https://admitos.in";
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

export const siteMetadata: Metadata = {
  metadataBase: new URL(siteUrl),
  alternates: { canonical: "/" },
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
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: `${title} | AdmitOS`,
      description,
      url: path,
      type: "website",
      siteName: "AdmitOS",
      ...socialPreview,
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | AdmitOS`,
      description,
      ...socialPreview,
    },
  };
}

export function noIndexMetadata(title: string, description: string): Metadata {
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title: `${title} | AdmitOS`,
      description,
      type: "website",
      siteName: "AdmitOS",
      ...socialPreview,
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | AdmitOS`,
      description,
      ...socialPreview,
    },
  };
}
