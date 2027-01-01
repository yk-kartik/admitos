"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Building2, Globe2, Search, Sparkles } from "lucide-react";
import { PageHeading } from "@/components/ui/page-heading";

type Institution = {
  id: string;
  name: string;
  ror: string | null;
  website: string | null;
  imageUrl: string | null;
  imageThumbnailUrl: string | null;
  countryCode: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  type: string;
  worksCount: number | null;
  updatedAt: string | null;
  source: string;
};

type SearchResponse = {
  data?: Institution[];
  total?: number | null;
  nextCursor?: string | null;
  source?: string;
  hasApiKey?: boolean;
  error?: string;
  code?: string;
};

const PAGE_SIZE = 50;

const FIELD_OPTIONS = [
  ["", "All fields"],
  ["computer-engineering", "Computer Science & Engineering"],
  ["medicine-health", "Medicine & Health"],
  ["business-economics", "Business & Economics"],
  ["arts-humanities", "Arts & Humanities"],
  ["natural-sciences", "Natural & Physical Sciences"],
  ["law-policy", "Law & Public Policy"],
  ["education", "Education"],
  ["architecture-built-environment", "Architecture & Built Environment"],
] as const;

function safeLabel(value: unknown, fallback: string): string {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return value.toLocaleString();
  return fallback;
}

function formatLocation(institution: Institution): string {
  return [
    safeLabel(institution.city, ""),
    safeLabel(institution.region, ""),
    safeLabel(institution.country, ""),
  ].filter(Boolean).join(", ") || safeLabel(institution.countryCode, "Location not listed");
}

function formatUpdatedAt(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return "date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "date unavailable"
    : new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(date);
}

function InstitutionMark({ institution, priority = false }: { institution: Institution; priority?: boolean }) {
  const faviconUrl = institution.website
    ? "https://www.google.com/s2/favicons?domain_url=" + encodeURIComponent(institution.website) + "&sz=128"
    : null;
  const preferred = institution.imageThumbnailUrl || institution.imageUrl || faviconUrl;
  const [failedImage, setFailedImage] = useState<{ preferred: string | null; fallbackFailed: boolean } | null>(null);
  const src = failedImage?.preferred === preferred
    ? failedImage.fallbackFailed ? null : faviconUrl
    : preferred;
  return (
    <div className="university-card-mark" aria-label={institution.name + " logo"}>
      {src ? (
        <Image
          src={src}
          alt={institution.name + " logo"}
          width={64}
          height={64}
          unoptimized
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          onError={() => setFailedImage({ preferred, fallbackFailed: src === faviconUrl })}
        />
      ) : <Building2 size={24} aria-hidden="true" />}
    </div>
  );
}

export function LiveUniversityDirectory({ initialQuery = "" }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [submittedQuery, setSubmittedQuery] = useState(initialQuery);
  const [country, setCountry] = useState("");
  const [field, setField] = useState("");
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageCursors, setPageCursors] = useState<string[]>(["*"]);
  const [currentPage, setCurrentPage] = useState(1);
  const [error, setError] = useState("");
  const [expandedInstitutionId, setExpandedInstitutionId] = useState<string | null>(null);

  const load = useCallback(async (cursor: string, page: number, signal?: AbortSignal) => {
    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), cursor });
      if (submittedQuery) params.set("q", submittedQuery);
      if (country) params.set("country", country);
      if (field) params.set("field", field);
      const response = await fetch(`/api/universities/search?${params.toString()}`, { cache: "no-store", signal });
      const payload = await response.json() as SearchResponse;
      if (!response.ok) throw new Error(payload.error ?? "University catalogue is unavailable.");
      const incoming = Array.isArray(payload.data) ? payload.data : [];
      setInstitutions(incoming);
      setCurrentPage(page);
      setPageCursors((current) => { const next = current.slice(0, page); if (payload.nextCursor) next[page] = payload.nextCursor; return next; });
      setTotal(typeof payload.total === "number" ? payload.total : null);
      setNextCursor(payload.nextCursor ?? null);
    } catch (caught) {
      if (caught instanceof Error && caught.name === "AbortError") return;
      setError(caught instanceof Error ? caught.message : "Could not load universities.");
      setInstitutions([]);
      setNextCursor(null);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [submittedQuery, country, field]);

  // Debounce text entry so a fast typist doesn't generate one directory request
  // per keystroke. Enter and the Search button still submit immediately.
  useEffect(() => {
    const timeout = window.setTimeout(() => setSubmittedQuery(query.trim()), 350);
    return () => window.clearTimeout(timeout);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    const initialLoad = window.setTimeout(() => void load("*", 1, controller.signal), 0);
    return () => {
      window.clearTimeout(initialLoad);
      controller.abort();
    };
  }, [load]);

  const countries = useMemo(() => [
    ["", "All countries"],
    ["US", "United States"],
    ["GB", "United Kingdom"],
    ["IN", "India"],
    ["CA", "Canada"],
    ["AU", "Australia"],
    ["DE", "Germany"],
    ["FR", "France"],
    ["NL", "Netherlands"],
    ["IE", "Ireland"],
    ["NZ", "New Zealand"],
    ["SG", "Singapore"],
  ], []);


  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextQuery = query.trim();
    setPageCursors(["*"]);
    setCurrentPage(1);
    setError("");
    setLoading(true);
    if (nextQuery === submittedQuery) void load("*", 1);
    else setSubmittedQuery(nextQuery);
  }

  function changeFilters(update: () => void) {
    update();
    setPageCursors(["*"]);
    setCurrentPage(1);
    setError("");
    setLoading(true);
  }

  return (
    <div className="workspace-page university-directory">
      <PageHeading
        eyebrow="LIVE GLOBAL INSTITUTION SEARCH"
        title="Find your university"
        description="Explore universities and colleges worldwide."
      />

      <form className="directory-toolbar" onSubmit={submitSearch}>
        <label className="directory-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => { const nextQuery = event.target.value; setQuery(nextQuery); setPageCursors(["*"]); setCurrentPage(1); setError(""); setLoading(nextQuery.trim() !== submittedQuery); }} placeholder="Search universities and colleges worldwide" aria-label="Search universities" />
        </label>
        <label className="select-control">
          <span>Field of study</span>
          <select value={field} onChange={(event) => changeFilters(() => setField(event.target.value))}>
            {FIELD_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="select-control">
          <span>Country</span>
          <select value={country} onChange={(event) => changeFilters(() => setCountry(event.target.value))}>
            {countries.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
        <button className="primary-button" type="submit">Search</button>
      </form>

      <p className="directory-filter-note">Subject filters show institutions with matching course titles in the indexed course catalogue. Institutions without indexed course records are not classified as offering—or not offering—a subject.</p>
      <div className="directory-results-heading">
        <div><strong>{total === null ? "—" : total.toLocaleString()} institutions</strong><span> · {institutions.length.toLocaleString()} loaded in this search</span></div>
        <span>Source: OpenAlex / Research Organization Registry</span>
      </div>
      {error && <div className="empty-state" role="alert"><strong>Live catalogue needs attention</strong><span>{error}</span></div>}
      {loading && (
        <div className="directory-skeleton-list" role="status" aria-label="Loading university results">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="directory-skeleton-card" key={index} aria-hidden="true">
              <span className="directory-skeleton-mark" />
              <div className="directory-skeleton-copy"><span /><span /><span /></div>
              <span className="directory-skeleton-action" />
            </div>
          ))}
          <span className="sr-only">Searching global institutions…</span>
        </div>
      )}

      {!loading && !error && institutions.length > 0 && (
        <div className="university-list">
          {institutions.map((institution, index) => (
            <article className="university-card" key={institution.id}>
              <InstitutionMark institution={institution} priority={index < 8} />
              <div className="university-card-main">
                <div className="university-card-heading">
                  <div><span className="university-kind">{safeLabel(institution.type, "Education institution") === "education" ? "Education institution" : safeLabel(institution.type, "Education institution")}</span><h2><Link className="live-university-title-link" href={"/universities/" + institution.name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "?id=" + encodeURIComponent(institution.id)} aria-label={`View ${institution.name} profile in AdmitOS`}>{institution.name}</Link></h2></div>
                  <span className="record-status">INSTITUTION LISTED</span>
                </div>
                <div className="university-card-meta">
                  <span className="university-location"><Globe2 size={14} aria-hidden="true" /> {formatLocation(institution)}</span>
                </div>
                {typeof institution.worksCount === "number" && Number.isFinite(institution.worksCount) && <div className="university-research-count">{institution.worksCount.toLocaleString()} research publications indexed</div>}
                <div className="study-area-list">
                  {typeof institution.countryCode === "string" && institution.countryCode.trim() && <span>{institution.countryCode.trim()}</span>}
                  {institution.ror && <span>ROR linked</span>}
                  <span>Updated {formatUpdatedAt(institution.updatedAt)}</span>
                </div>
              </div>
              <div className="live-university-actions">
                {institution.website ? <a href={institution.website} target="_blank" rel="noreferrer" className="secondary-button">Official website <ArrowUpRight size={14} /></a> : null}
                <button
                  type="button"
                  className="secondary-button"
                  aria-expanded={expandedInstitutionId === institution.id}
                  aria-controls={`institution-overview-${institution.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`}
                  onClick={() => setExpandedInstitutionId((current) => current === institution.id ? null : institution.id)}
                >
                  <Sparkles size={14} />
                  {expandedInstitutionId === institution.id ? "Hide university overview" : "University snapshot"}
                </button>
              </div>
              {expandedInstitutionId === institution.id && (
                <section
                  id={`institution-overview-${institution.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`}
                  className="live-research-result"
                  aria-label={`University overview for ${institution.name}`}
                >
                  <div className="live-research-heading"><strong>{institution.name} — University overview</strong><span>Directory information</span></div>
                  <p>
                    {institution.name} is listed in the AdmitOS global institution directory
                    {institution.type ? ` as a ${institution.type.toLowerCase()} institution` : ""}
                    {formatLocation(institution) !== "Location not listed" ? ` based in ${formatLocation(institution)}` : ""}.
                    {typeof institution.worksCount === "number" && Number.isFinite(institution.worksCount)
                      ? ` The directory records ${institution.worksCount.toLocaleString()} research publications indexed for this institution.`
                      : ""}
                    {institution.website
                      ? " Visit its official website for its history, academic departments, programmes, admissions and campus information."
                      : " Official website and further institutional details are not currently listed."}
                  </p>
                  {institution.website && <div className="live-research-sources"><strong>Official university website</strong><a href={institution.website} target="_blank" rel="noreferrer">{institution.website}</a></div>}
                  <small>This overview uses available directory metadata; it is not live AI-generated research. Check the university&apos;s official website for current details.</small>
                </section>
              )}
            </article>
          ))}
        </div>
      )}

      {!loading && !error && institutions.length === 0 && <div className="empty-state"><strong>No matching institutions found</strong><span>Try another name or country.</span></div>}

      {total !== null && total > PAGE_SIZE && !error && (
        <nav className="directory-pagination" aria-label="University results pages">
          <button type="button" className="secondary-button" disabled={currentPage === 1 || loading} onClick={() => { const cursor = pageCursors[currentPage - 2]; if (cursor) { setLoading(true); void load(cursor, currentPage - 1); } }}>Previous</button>
          {Array.from({ length: Math.min(5, Math.ceil(total / PAGE_SIZE)) }, (_, index) => {
            const page = Math.max(1, Math.min(Math.ceil(total / PAGE_SIZE) - 4, currentPage - 2)) + index;
            const cursor = page === 1 ? "*" : pageCursors[page - 1];
            return <button key={page} type="button" className={page === currentPage ? "page-number page-number-active" : "page-number"} aria-current={page === currentPage ? "page" : undefined} disabled={!cursor || loading} onClick={() => { setLoading(true); void load(cursor, page); }}>{page}</button>;
          })}
          <button type="button" className="secondary-button" disabled={!nextCursor || loading} onClick={() => { if (nextCursor) { setLoading(true); void load(nextCursor, currentPage + 1); } }}>Next</button>
        </nav>
      )}
    </div>
  );
}
