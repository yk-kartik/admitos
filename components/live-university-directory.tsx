"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowUpRight, Building2, Globe2, LoaderCircle, Search, Sparkles } from "lucide-react";
import { PageHeading } from "@/components/ui/page-heading";

type Institution = {
  id: string;
  name: string;
  ror: string | null;
  website: string | null;
  countryCode: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  type: string;
  worksCount: number | null;
  updatedAt: string | null;
  source: string;
};

type ResearchResult = { report: string; citations: { title: string; url: string }[]; searchSuggestions: string[]; model: string; generatedAt: string };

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

export function LiveUniversityDirectory() {
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [country, setCountry] = useState("");
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageCursors, setPageCursors] = useState<string[]>(["*"]);
  const [currentPage, setCurrentPage] = useState(1);
  const [error, setError] = useState("");
  const [researchingId, setResearchingId] = useState("");
  const [researchResults, setResearchResults] = useState<Record<string, ResearchResult>>({});
  const [researchErrors, setResearchErrors] = useState<Record<string, string>>({});

  const load = useCallback(async (cursor: string, page: number, signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), cursor });
      if (submittedQuery) params.set("q", submittedQuery);
      if (country) params.set("country", country);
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
      setLoading(false);
    }
  }, [submittedQuery, country]);

  useEffect(() => {
    const initialQuery = new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
    if (initialQuery) {
      setQuery(initialQuery);
      setSubmittedQuery(initialQuery);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setPageCursors(["*"]);
    setCurrentPage(1);
    void load("*", 1, controller.signal);
    return () => controller.abort();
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

  async function researchInstitution(institution: Institution) {
    setResearchingId(institution.id);
    setResearchErrors((current) => ({ ...current, [institution.id]: "" }));
    try {
      const response = await fetch("/api/universities/research", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: institution.name, country: institution.country, website: institution.website }),
      });
      const payload = await response.json() as { data?: unknown; error?: string };
      if (!response.ok || !payload.data || typeof payload.data !== "object") throw new Error(payload.error ?? "Research could not be completed.");
      const raw = payload.data as Record<string, unknown>;
      const report = typeof raw.report === "string" ? raw.report : raw.report == null ? "" : JSON.stringify(raw.report, null, 2);
      if (!report) throw new Error("Research returned an empty report. Please try again.");
      const result: ResearchResult = {
        report,
        citations: Array.isArray(raw.citations) ? raw.citations.filter((item): item is { title: string; url: string } => Boolean(item) && typeof item === "object" && typeof (item as Record<string, unknown>).title === "string" && typeof (item as Record<string, unknown>).url === "string") : [],
        searchSuggestions: Array.isArray(raw.searchSuggestions) ? raw.searchSuggestions.filter((item): item is string => typeof item === "string") : [],
        model: typeof raw.model === "string" ? raw.model : "Google Search",
        generatedAt: typeof raw.generatedAt === "string" ? raw.generatedAt : new Date().toISOString(),
      };
      setResearchResults((current) => ({ ...current, [institution.id]: result }));
    } catch (caught) {
      setResearchErrors((current) => ({ ...current, [institution.id]: caught instanceof Error ? caught.message : "Research failed." }));
    } finally {
      setResearchingId("");
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmittedQuery(query.trim());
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
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search universities and colleges worldwide" aria-label="Search universities" />
        </label>
        <label className="select-control">
          <span>Country</span>
          <select value={country} onChange={(event) => setCountry(event.target.value)}>
            {countries.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
        <button className="primary-button" type="submit">Search</button>
      </form>

      <div className="directory-results-heading">
        <div><strong>{total === null ? "—" : total.toLocaleString()} institutions</strong><span> · {institutions.length.toLocaleString()} loaded in this search</span></div>
        <span>Source: OpenAlex / Research Organization Registry</span>
      </div>
      {error && <div className="empty-state" role="alert"><strong>Live catalogue needs attention</strong><span>{error}</span></div>}
      {loading && <div className="empty-state" role="status"><LoaderCircle className="spinning" size={20} /><strong>Searching global institutions…</strong></div>}

      {!loading && !error && institutions.length > 0 && (
        <div className="university-list">
          {institutions.map((institution) => (
            <article className="university-card" key={institution.id}>
              <div className="university-card-mark" aria-hidden="true"><Building2 size={20} /></div>
              <div className="university-card-main">
                <div className="university-card-heading">
                  <div><span className="university-kind">{safeLabel(institution.type, "Education institution") === "education" ? "Education institution" : safeLabel(institution.type, "Education institution")}</span><h2><a className="live-university-title-link" href={"/universities/" + institution.name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")} aria-label={`View ${institution.name} profile in AdmitOS`}>{institution.name}</a></h2></div>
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
                <button type="button" className="secondary-button" disabled={researchingId === institution.id} onClick={() => void researchInstitution(institution)}>
                  {researchingId === institution.id ? <LoaderCircle size={14} className="spinning" /> : <Sparkles size={14} />}
                  {researchingId === institution.id ? "Researching…" : "Google AI research"}
                </button>
              </div>
              {researchErrors[institution.id] && <p className="error-message" role="alert">{researchErrors[institution.id]}</p>}
              {researchResults[institution.id] && (
                <section className="live-research-result" aria-label={`Google-grounded research for ${institution.name}`}>
                  <div className="live-research-heading"><strong>Google-grounded admissions research</strong><span>{researchResults[institution.id].model}</span></div>
                  <p>{researchResults[institution.id].report}</p>
                  {researchResults[institution.id].citations.length > 0 && <div className="live-research-sources"><strong>Sources</strong>{researchResults[institution.id].citations.map((citation) => <a key={citation.url} href={citation.url} target="_blank" rel="noreferrer">{citation.title}</a>)}</div>}
                  {researchResults[institution.id].searchSuggestions.length > 0 && <div className="live-research-suggestions"><strong>Google Search suggestions</strong>{researchResults[institution.id].searchSuggestions.map((suggestion) => <a key={suggestion} href={`https://www.google.com/search?q=${encodeURIComponent(suggestion)}`} target="_blank" rel="noreferrer">{suggestion}</a>)}</div>}
                  <small>Generated {new Date(researchResults[institution.id].generatedAt).toLocaleString()}. Confirm critical facts on official sources before applying.</small>
                </section>
              )}
            </article>
          ))}
        </div>
      )}

      {!loading && !error && institutions.length === 0 && <div className="empty-state"><strong>No matching institutions found</strong><span>Try another name or country.</span></div>}

      {total !== null && total > PAGE_SIZE && !error && (
        <nav className="directory-pagination" aria-label="University results pages">
          <button type="button" className="secondary-button" disabled={currentPage === 1 || loading} onClick={() => { const cursor = pageCursors[currentPage - 2]; if (cursor) void load(cursor, currentPage - 1); }}>Previous</button>
          {Array.from({ length: Math.min(5, Math.ceil(total / PAGE_SIZE)) }, (_, index) => {
            const page = Math.max(1, Math.min(Math.ceil(total / PAGE_SIZE) - 4, currentPage - 2)) + index;
            const cursor = page === 1 ? "*" : pageCursors[page - 1];
            return <button key={page} type="button" className={page === currentPage ? "page-number page-number-active" : "page-number"} aria-current={page === currentPage ? "page" : undefined} disabled={!cursor || loading} onClick={() => void load(cursor, page)}>{page}</button>;
          })}
          <button type="button" className="secondary-button" disabled={!nextCursor || loading} onClick={() => nextCursor && void load(nextCursor, currentPage + 1)}>Next</button>
        </nav>
      )}
    </div>
  );
}
