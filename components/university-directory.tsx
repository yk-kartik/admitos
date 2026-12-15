"use client";

import { ArrowUpRight, MapPin, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { University } from "@/types/domain";
import { PageHeading } from "@/components/ui/page-heading";
import { BudgetCalculator } from "@/components/budget-calculator";

type UniversityDirectoryProps = {
  universities: University[];
};

const FIELD_OPTIONS = [
  "All fields",
  "Engineering & Technology",
  "Medicine & Health",
  "Business & Economics",
  "Arts & Humanities",
  "Natural & Physical Sciences",
  "Law & Public Policy",
  "Education",
] as const;

const FIELD_TERMS: Record<(typeof FIELD_OPTIONS)[number], string[]> = {
  "All fields": [],
  "Engineering & Technology": ["engineering", "technology", "computer", "computing", "software", "artificial intelligence", "data science", "robotics", "electrical", "mechanical", "civil", "chemical", "design technology"],
  "Medicine & Health": ["medicine", "medical", "health", "nursing", "clinical", "dentistry", "pharmacy", "biomedical", "public health", "physiotherapy", "life sciences"],
  "Business & Economics": ["business", "economics", "finance", "accounting", "management", "marketing", "entrepreneurship"],
  "Arts & Humanities": ["arts", "humanities", "history", "literature", "languages", "philosophy", "media", "communication", "design", "music"],
  "Natural & Physical Sciences": ["science", "physics", "chemistry", "biology", "mathematics", "environment", "astronomy", "geology"],
  "Law & Public Policy": ["law", "policy", "politics", "international relations", "governance", "public administration"],
  "Education": ["education", "teaching", "pedagogy", "learning sciences"],
};

function matchesField(university: University, field: (typeof FIELD_OPTIONS)[number]) {
  if (field === "All fields") return true;
  const terms = FIELD_TERMS[field];
  const programText = university.programs
    .map((program) => `${program.field ?? ""} ${program.name}`)
    .join(" ")
    .toLocaleLowerCase();
  const areaText = university.studyAreas.value.join(" ").toLocaleLowerCase();
  return terms.some((term) => programText.includes(term) || areaText.includes(term));
}

export function UniversityDirectory({ universities }: UniversityDirectoryProps) {
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("All destinations");
  const [field, setField] = useState<(typeof FIELD_OPTIONS)[number]>("All fields");
  const destinations = [...new Set(universities.map((item) => item.country).filter((value): value is string => Boolean(value)))];
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredUniversities = universities.filter((university) => {
    const matchesCountry = country === "All destinations" || university.country === country;
    const searchable = [
      university.name,
      university.country,
      university.city,
      ...university.studyAreas.value,
      ...university.programs.map((program) => program.name),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return matchesCountry && matchesField(university, field) && searchable.includes(normalizedQuery);
  });

  return (
    <div className="workspace-page university-directory">
      <PageHeading
        eyebrow="UNIVERSITY SEARCH"
        title="Build your shortlist"
        description="Find institutions and programmes in the subject area you actually want to study."
        badge="CATALOGUE"
      />

      <div className="directory-toolbar">
        <label className="directory-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search universities or programmes"
            aria-label="Search universities or programmes"
          />
        </label>
        <label className="select-control">
          <span>Field of study</span>
          <select value={field} onChange={(event) => setField(event.target.value as (typeof FIELD_OPTIONS)[number])}>
            {FIELD_OPTIONS.map((option) => <option key={option}>{option}</option>)}
          </select>
        </label>
        <label className="select-control">
          <span>Destination</span>
          <select value={country} onChange={(event) => setCountry(event.target.value)}>
            <option>All destinations</option>
            {destinations.map((destination) => (
              <option key={destination}>{destination}</option>
            ))}
          </select>
        </label>
      </div>

      <BudgetCalculator compact />

      <div className="directory-results-heading">
        <div>
          <strong>{filteredUniversities.length} institutions</strong>
          <span> · matching your filters</span>
        </div>
        <span>Programme availability depends on verified institution data</span>
      </div>

      {filteredUniversities.length > 0 ? (
        <div className="university-list">
          {filteredUniversities.map((university) => {
            const matchingPrograms = field === "All fields"
              ? university.programs
              : university.programs.filter((program) => {
                  const text = `${program.field ?? ""} ${program.name}`.toLocaleLowerCase();
                  return FIELD_TERMS[field].some((term) => text.includes(term));
                });
            const matchingAreas = field === "All fields"
              ? university.studyAreas.value
              : university.studyAreas.value.filter((area) =>
                  FIELD_TERMS[field].some((term) => area.toLocaleLowerCase().includes(term)),
                );
            return (
              <article className="university-card" key={university.slug}>
                <div className="university-card-mark" aria-hidden="true">
                  {university.name
                    .split(" ")
                    .filter((word) => word.length > 2)
                    .slice(0, 2)
                    .map((word) => word[0])
                    .join("")}
                </div>
                <div className="university-card-main">
                  <div className="university-card-heading">
                    <div>
                      <span className="university-kind">{university.institutionType}</span>
                      <h2>{university.name}</h2>
                    </div>
                    <span className="record-status">{university.source.verificationStatus.replaceAll("-", " ").toUpperCase()}</span>
                  </div>
                  <p>{university.overview.value}</p>
                  <div className="university-card-meta">
                    <span><MapPin size={14} aria-hidden="true" /> {university.city ? `${university.city}, ` : "Location not provided"}{university.country ? ` · ${university.country}` : ""}</span>
                    <span>{matchingPrograms.length} matching programmes</span>
                  </div>
                  <div className="study-area-list" aria-label="Matching study areas">
                    {(matchingAreas.length ? matchingAreas : matchingPrograms.map((program) => program.name)).map((area) => <span key={area}>{area}</span>)}
                  </div>
                </div>
                <Link
                  className="university-card-link"
                  href={`/universities/${university.slug}`}
                  aria-label={`View ${university.name} profile`}
                >
                  <ArrowUpRight size={17} aria-hidden="true" />
                </Link>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">
          <strong>No institutions match those filters</strong>
          <span>Try a different field, destination, or search term.</span>
        </div>
      )}

      <p className="data-disclaimer">
        Check each institution’s official website for current programme availability, entry requirements, deadlines and fees. Records without a verified source should not be treated as confirmed.
      </p>
    </div>
  );
}
