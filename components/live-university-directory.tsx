"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Building2, Globe2, LoaderCircle, Search } from "lucide-react";
import { PageHeading } from "@/components/ui/page-heading";
import { BudgetCalculator } from "@/components/budget-calculator";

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

export function LiveUniversityDirectory() {
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [country, setCountry] = useState("");
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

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

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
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
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search 25,000+ universities and colleges" aria-label="Search universities" />
        </label>
        <label className="select-control">
          <span>Country</span>
          <select value={country} onChange={(event) => setCountry(event.target.value)}>
            {countries.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
        <button className="primary-button" type="submit">Search</button>
      </form>

      <BudgetCalculator compact />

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
                  <div><span className="university-kind">{institution.type === "education" ? "Education institution" : institution.type}</span><h2>{institution.name}</h2></div>
                  <span className="record-status">DIRECTORY RECORD</span>
                </div>
                <div className="university-card-meta">
                  <span><Globe2 size={14} aria-hidden="true" /> {[institution.city, institution.region, institution.country].filter(Boolean).join(", ") || institution.countryCode || "Location not listed"}</span>
                  {institution.worksCount !== null && <span>{institution.worksCount.toLocaleString()} research works indexed</span>}
                </div>
                <div className="study-area-list">
                  {institution.countryCode && <span>{institution.countryCode}</span>}
                  {institution.ror && <span>ROR linked</span>}
                  <span>Updated {institution.updatedAt ?? "date unavailable"}</span>
                </div>
              </div>
              {institution.website ? <a className="university-card-link" href={institution.website} target="_blank" rel="noreferrer" aria-label={`Open official website for ${institution.name}`}><ArrowUpRight size={17} aria-hidden="true" /></a> : <span className="university-card-link" aria-label="Official website unavailable"><ArrowUpRight size={17} aria-hidden="true" /></span>}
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
          {!hasApiKey && <span>To page beyond OpenAlex's first 10,000 records, configure a free OPENALEX_API_KEY.</span>}
        </div>
      )}

      <p className="data-disclaimer">OpenAlex classifies education institutions and maps them to ROR. This registry supplies discovery metadata, not a complete course catalogue. Fees, entry requirements, scholarships, deadlines and portal links must be separately checked against each institution's official pages.</p>
    </div>
  );
}
