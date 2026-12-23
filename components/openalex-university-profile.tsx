"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Building2, Globe2, MapPin } from "lucide-react";

type Institution = {
  id: string; name: string; website: string | null; countryCode: string | null;
  city: string | null; region: string | null; country: string | null;
  type: string; worksCount: number | null; updatedAt: string | null;
};

function slugify(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function OpenAlexUniversityProfile({ slug }: { slug: string }) {
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const query = slug.replace(/-/g, " ");
        const response = await fetch("/api/universities/search?" + new URLSearchParams({ q: query, limit: "100", cursor: "*" }), { cache: "no-store", signal: controller.signal });
        const payload = await response.json() as { data?: Institution[]; error?: string };
        if (!response.ok) throw new Error(payload.error ?? "University directory is unavailable.");
        const match = (payload.data ?? []).find((item) => slugify(item.name) === slug);
        if (!match) throw new Error("This university is not currently present in the searchable directory.");
        setInstitution(match);
      } catch (caught) {
        if (caught instanceof Error && caught.name === "AbortError") return;
        setError(caught instanceof Error ? caught.message : "Could not load this university profile.");
      } finally {
        setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [slug]);

  return (
    <main className="workspace-page university-detail openalex-university-profile">
      <Link className="text-action" href="/universities"><ArrowLeft size={14} aria-hidden="true" /> Back to universities</Link>
      {loading ? <div className="empty-state" role="status">Loading university profile…</div> : error ? <div className="empty-state" role="alert"><strong>University profile unavailable</strong><span>{error}</span></div> : institution ? <>
        <header className="page-heading">
          <p className="page-heading-eyebrow">GLOBAL UNIVERSITY DIRECTORY · {institution.countryCode ?? "COUNTRY NOT LISTED"}</p>
          <h1>{institution.name}</h1>
          <p>University profile in AdmitOS</p>
        </header>
        <div className="detail-location-line"><MapPin size={15} aria-hidden="true" /><span>{[institution.city, institution.region, institution.country].filter(Boolean).join(", ") || "Location not listed"}</span><span className="detail-divider" /><span>{institution.type}</span></div>
        <section className="detail-overview-grid">
          <article className="section-card detail-overview-card">
            <span className="university-card-mark"><Building2 size={20} /></span>
            <h2>University overview</h2>
            <p>{institution.name} is listed in the OpenAlex global education-institution directory.</p>
            <dl className="source-metadata">
              <div><dt>Location</dt><dd>{[institution.city, institution.region, institution.country].filter(Boolean).join(", ") || "Not provided by directory"}</dd></div>
              <div><dt>Institution type</dt><dd>{institution.type}</dd></div>
              <div><dt>Research works indexed</dt><dd>{institution.worksCount?.toLocaleString() ?? "Not provided"}</dd></div>
              <div><dt>Directory updated</dt><dd>{institution.updatedAt ?? "Not provided"}</dd></div>
              <div><dt>OpenAlex record</dt><dd>{institution.id}</dd></div>
            </dl>
            {institution.website && <a className="secondary-button" href={institution.website} target="_blank" rel="noreferrer">Official website <ArrowUpRight size={14} /></a>}
          </article>
          <aside className="verification-card"><Globe2 size={18} /><div><strong>Directory information</strong><p>Only the facts shown here are currently available from the institution directory. Course-level fees, admissions requirements, scholarships, deadlines and application links have not been verified on this profile.</p></div></aside>
        </section>
        <section className="section-card detail-section"><h2>Courses and admissions</h2><p className="data-disclaimer">Course-specific information and current entry requirements will appear here only when supported by reliable, university-specific sources. No Edinburgh information is reused on this page.</p></section>
        <section className="section-card detail-section"><h2>Fees and scholarships</h2><p className="data-disclaimer">Tuition fees, funding amounts and deadlines are not provided by the directory record and are not estimated.</p></section>
      </> : null}
    </main>
  );
}
