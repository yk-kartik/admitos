import "@/app/live-university-directory.css";
import { LiveUniversityDirectory } from "@/components/live-university-directory";
import { publicPageMetadata } from "@/lib/site-metadata";

export const metadata = publicPageMetadata(
  "/universities",
  "Universities",
  "Search a live global directory of universities and education institutions in AdmitOS.",
);

export default async function UniversitiesPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string | string[] }>;
}) {
  const params = searchParams ? await searchParams : {};
  const rawQuery = Array.isArray(params.q) ? params.q[0] : params.q;
  const initialQuery = rawQuery?.trim().slice(0, 120) ?? "";
  return <LiveUniversityDirectory key={initialQuery} initialQuery={initialQuery} />;
}
