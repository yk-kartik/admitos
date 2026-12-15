import "@/app/live-university-directory.css";
import { LiveUniversityDirectory } from "@/components/live-university-directory";
import { publicPageMetadata } from "@/lib/site-metadata";

export const metadata = publicPageMetadata(
  "/universities",
  "Universities",
  "Search a live global directory of universities and education institutions in AdmitOS.",
);

export default function UniversitiesPage() {
  return <LiveUniversityDirectory />;
}
