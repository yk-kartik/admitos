import { redirect } from "next/navigation";
import { publicPageMetadata } from "@/lib/site-metadata";

export const metadata = publicPageMetadata(
  "/universities/edinburgh",
  "University of Edinburgh",
  "Explore the University of Edinburgh profile, courses, admissions, funding, rankings and campus information in AdmitOS.",
);

export default function EdinburghUniversityPage() {
  // Serve the existing standalone HTML directly. The site's global security
  // headers intentionally prohibit iframe embedding, so do not wrap this page
  // in an iframe (which causes the browser's blocked-content screen).
  redirect("/universities/edinburgh.html");
}
