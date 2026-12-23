# University profile data

The profile route uses one reusable React component and one JSON record per pilot university. OpenAlex remains the institution-discovery source for records outside the curated pilot; it is not treated as a source for programme fees, entry requirements, scholarships or deadlines.

## Field provenance

Every displayed fact uses:

- `value`: the value shown to students, or `null` when unavailable.
- `sourceUrl`: the exact page/document supporting that fact.
- `verifiedAt`: date a human or approved verification process last checked the fact.
- `verificationStatus`: `verified`, `unverified`, `stale`, `conflicting`, `missing-source`, or `mock`.

Mock values are suppressed from the public database-backed profile. A source URL alone does not make a fact verified.

## Photo policy

A photo is rendered only when it has all of:

- a stored asset URL,
- a source URL,
- a named licence,
- a credit/attribution,
- useful alt text.

The 8 gallery slots are intentionally empty until licensing and attribution are documented. Do not copy photos from the sample ZIP into production without confirming their rights and credit.

## Pilot

The current pilot records are Cambridge, King's College London, Imperial, UCL, Edinburgh, Oxford, Manchester, LSE, Warwick and Bristol. At this stage the records contain university identity and official homepage references only. Course, fee, deadline, ranking, admissions and photo facts remain unavailable until sourced and checked.

## Integration

- `data/universities/index.ts` reads the existing PostgreSQL university/programme/admissions/deadline/scholarship/contact repositories first.
- Curated JSON records are the fallback for the ten pilot slugs.
- Other OpenAlex institutions are rendered through the same profile component using only directory metadata.
- The original `public/universities/edinburgh.html` remains untouched.
