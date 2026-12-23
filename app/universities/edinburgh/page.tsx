import { publicPageMetadata } from "@/lib/site-metadata";

export const metadata = publicPageMetadata(
  "/universities/edinburgh",
  "University of Edinburgh",
  "Explore the University of Edinburgh profile, courses, admissions, funding, rankings and campus information in AdmitOS.",
);

export default function EdinburghUniversityPage() {
  return (
    <main style={{ width: "100%", minHeight: "100dvh", overflow: "hidden" }}>
      <iframe
        title="University of Edinburgh — AdmitOS university profile"
        src="/universities/edinburgh.html"
        style={{ display: "block", width: "100%", height: "100dvh", border: 0 }}
        loading="eager"
        allow="fullscreen"
      />
    </main>
  );
}
