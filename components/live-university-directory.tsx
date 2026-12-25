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
  catalogue?: { initialized: boolean; completed: boolean; importedCount: number; totalCount: number; lastSyncedAt: string | null } | null;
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
  const [hasApiKey, setHasApiKey] = useState(false);
  const [catalogue, setCatalogue] = useState<SearchResponse["catalogue"]>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [researchingId, setResearchingId] = useState("");
  const [researchResults, setResearchResults] = useState<Record<string, ResearchResult>>({});
  const [researchErrors, setResearchErrors] = useState<Record<string, string>>({});

  const load = useCallback(async (cursor: string, append: boolean, signal?: AbortSignal) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), cursor });
      if (submittedQuery) params.set("q", submittedQuery);
      if (country) params.set("country", country);
      const response = await fetch(`/api/universities/search?${params.toString()}`, { cache: "no-store", signal });
      const payload = await response.json() as SearchResponse;
      if (!response.ok) throw new Error(payload.error ?? "University catalogue is unavailable.");
      const incoming = Array.isArray(payload.data) ? payload.data : [];
      setInstitutions((current) => append ? [...current, ...incoming] : incoming);
      setTotal(typeof payload.total === "number" ? payload.total : null);
      setNextCursor(payload.nextCursor ?? null);
      setHasApiKey(Boolean(payload.hasApiKey));
      setCatalogue(payload.catalogue ?? null);
    } catch (caught) {
      if (caught instanceof Error && caught.name === "AbortError") return;
      setError(caught instanceof Error ? caught.message : "Could not load universities.");
      if (!append) setInstitutions([]);
      setNextCursor(null);
    } finally {
      setLoading(false);
      setLoadingMore(false);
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
    void load("*", false, controller.signal);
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
      const payload = await response.json() as { data?: ResearchResult; error?: string };
      if (!response.ok || !payload.data) throw new Error(payload.error ?? "Research could not be completed.");
      setResearchResults((current) => ({ ...current, [institution.id]: payload.data! }));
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
        description="Search the live OpenAlex education-institution registry. Institution identity and homepage are directory data—not verified admissions requirements."
        badge="LIVE CATALOGUE"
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
      {catalogue && (
        <section className="catalogue-sync-status" aria-label="Persistent catalogue import progress">
          <div className="catalogue-sync-heading">
            <strong>{catalogue.initialized ? (catalogue.completed ? "Persistent catalogue is up to date" : "Persistent catalogue is refreshing") : "Preparing the persistent global catalogue"}</strong>
            <span>{catalogue.importedCount.toLocaleString()} / {catalogue.totalCount.toLocaleString()} records in this sync</span>
          </div>
          <div className="catalogue-sync-track" role="progressbar" aria-label="Catalogue import progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={catalogue.totalCount > 0 ? Math.min(100, Math.round(catalogue.importedCount / catalogue.totalCount * 100)) : 0}>
            <span style={{ width: catalogue.totalCount > 0 ? `${Math.min(100, catalogue.importedCount / catalogue.totalCount * 100)}%` : "0%" }} />
          </div>
          <small>{catalogue.initialized ? "Searches use the saved PostgreSQL catalogue." : "Live OpenAlex search remains active until the first complete import finishes."}{catalogue.lastSyncedAt ? ` Last sync: ${new Date(catalogue.lastSyncedAt).toLocaleString()}.` : " Waiting for the first scheduled sync."}</small>
        </section>
      )}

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
                  <span className="record-status">DIRECTORY RECORD</span>
                </div>
                <div className="university-card-meta">
                  <span><Globe2 size={14} aria-hidden="true" /> {formatLocation(institution)}</span>
                  {typeof institution.worksCount === "number" && Number.isFinite(institution.worksCount) && <span>{institution.worksCount.toLocaleString()} research works indexed</span>}
                </div>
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

      {nextCursor && !error && (
        <div className="directory-load-more">
          <button className="secondary-button" type="button" disabled={loadingMore} onClick={() => void load(nextCursor, true)}>
            {loadingMore ? "Loading more…" : "Load more institutions"}
          </button>
          {!hasApiKey && <span>To load additional pages from OpenAlex, configure a free OPENALEX_API_KEY.</span>}
        </div>
      )}

      <p className="data-disclaimer">OpenAlex classifies education institutions and maps them to ROR. This registry supplies discovery metadata, not a complete course catalogue. Fees, entry requirements, scholarships, deadlines and portal links must be separately checked against each institution's official pages.</p>
    </div>
  );
}
