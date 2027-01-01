import { permanentRedirect } from "next/navigation";
import { publicPageMetadata } from "@/lib/site-metadata";

export const metadata = publicPageMetadata(
  "/universities/edinburgh",
  "University of Edinburgh",
  "Explore the University of Edinburgh profile, courses, admissions, funding, rankings and campus information in AdmitOS.",
);

export default function EdinburghUniversityPage() {
  permanentRedirect("/universities/university-of-edinburgh");
}
