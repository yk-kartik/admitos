"use client";

import { CircleHelp, GraduationCap } from "lucide-react";
import type { ScholarshipOpportunity } from "@/types";
import { PageHeading } from "@/components/ui/page-heading";
import { PanelHeading } from "@/components/ui/panel-heading";
import { useState } from "react";

type ScholarshipWorkspaceProps = {
  opportunities: ScholarshipOpportunity[];
};

export function ScholarshipWorkspace({ opportunities }: ScholarshipWorkspaceProps) {
  const [selectedArea, setSelectedArea] = useState("All areas");
  const verifiedOpportunities = opportunities.filter(
    (item) => item.isMock === false && Boolean(item.sourceUrl) && Boolean(item.lastVerifiedAt),
  );
  const focusAreas = [...new Set(verifiedOpportunities.flatMap((item) => item.focusAreas))];
  const filteredOpportunities = selectedArea === "All areas"
    ? verifiedOpportunities
    : verifiedOpportunities.filter((item) => item.focusAreas.includes(selectedArea));

  return (
    <div className="workspace-page scholarship-workspace">
      <PageHeading
        eyebrow="FUNDING DISCOVERY"
        title="Scholarship shortlist"
        description="Explore funding only when its provider, eligibility, deadline, and official source can be checked."
        badge="SOURCE-VERIFIED LISTINGS"
      />
      <section className="funding-overview" aria-label="Funding data status">
        <div><span>Verified opportunities</span><strong>{verifiedOpportunities.length}</strong></div>
        <div><span>Unverified sample data</span><strong>Hidden</strong></div>
        <p><CircleHelp size={14} aria-hidden="true" /> AdmitOS does not invent award amounts or deadlines. Check each provider&apos;s official page before applying.</p>
      </section>
      <div className="scholarship-toolbar">
        <div>
          <PanelHeading eyebrow="OPPORTUNITY CATALOG" title="Explore awards" />
          <span className="toolbar-caption">{filteredOpportunities.length} verified records</span>
        </div>
        {focusAreas.length > 0 && <label className="select-control">
          <span>Study area</span>
          <select value={selectedArea} onChange={(event) => setSelectedArea(event.target.value)}>
            <option>All areas</option>
            {focusAreas.map((area) => <option key={area}>{area}</option>)}
          </select>
        </label>}
      </div>
      {filteredOpportunities.length ? (
        <div className="scholarship-opportunity-list">
          {filteredOpportunities.map((opportunity) => (
            <article className="scholarship-opportunity" key={opportunity.id}>
              <div className="scholarship-opportunity-main">
                <div className="scholarship-opportunity-topline">
                  <span className="opportunity-category"><GraduationCap size={13} aria-hidden="true" /> {opportunity.degreeLevels.join(" · ")}</span>
                  <span className="record-status">Source checked</span>
                </div>
                <h2>{opportunity.name}</h2>
                <span className="opportunity-provider">{opportunity.provider}</span>
                <p>{opportunity.summary}</p>
                <div className="study-area-list">{opportunity.focusAreas.map((area) => <span key={area}>{area}</span>)}</div>
                <div className="eligibility-summary"><strong>Eligibility</strong><ul>{opportunity.eligibility.map((item) => <li key={item}>{item}</li>)}</ul></div>
              </div>
              <aside className="opportunity-side">
                <span className="award-label">Award</span>
                <strong>{opportunity.award}</strong>
                <span className="opportunity-deadline">{opportunity.deadline}</span>
                <span className="opportunity-destination">{opportunity.eligibleRegions.join(" · ")}</span>
                <a className="secondary-button" href={opportunity.sourceUrl!} target="_blank" rel="noreferrer">Official source</a>
                <small>Last checked {opportunity.lastVerifiedAt ? new Date(opportunity.lastVerifiedAt).toLocaleDateString() : "not recorded"}</small>
              </aside>
            </article>
          ))}
        </div>
      ) : (
        <section className="section-card scholarship-empty-state" role="status">
          <span className="profile-section-icon"><GraduationCap size={18} aria-hidden="true" /></span>
          <h2>{selectedArea === "All areas" ? "No source-verified scholarships published yet" : `No verified scholarships for ${selectedArea} yet`}</h2>
          <p>There are currently no scholarship records in the verified catalogue. We have hidden sample awards and fictional deadlines rather than risk misleading your applications.</p>
        </section>
      )}
    </div>
  );
}