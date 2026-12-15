# AdmitOS

AdmitOS is a student workspace for global university discovery, admissions research, scholarships, study planning, application preparation, and student life.

## Live data and AI integrations

- The global university directory queries the live OpenAlex institution API, filtered to the education category. It supports name/country search and cursor pagination (up to 100 records per request). The education category includes universities, colleges, and other education institutions; it is not a university-only count.
- A scheduled, resumable catalogue importer stores OpenAlex education-institution records in PostgreSQL. It imports 5 cursor pages per daily run, upserts institution identity and homepage metadata, and retains cursor/count state so imports continue across invocations. Imported records remain `unverified` and do not create admissions facts.
- OpenAlex supplies institution identity and discovery metadata such as name, ROR identifier, homepage, location, and indexed research-work count. It does not provide a complete or authoritative catalogue of courses, fees, admission requirements, scholarships, deadlines, or application portals.
- Set `OPENALEX_API_KEY` as a server-side Vercel environment variable for authenticated cursor pagination beyond the first page. The key must be activated by verifying the OpenAlex email. Never expose it to browser code or commit it to the repository. The directory API caches public catalogue responses briefly to reduce repeated upstream usage.
- University-specific admissions research is requested on demand through Gemini with Google Search grounding. Reports, grounding citations, model, and generation time are cached in PostgreSQL for seven days to avoid repeated searches; students must verify critical dates, fees, eligibility, and portal instructions against the official university source.
- Application Copilot uses Gemini to draft written answers from facts in the signed-in student's saved profile. Drafts are labelled for human review and do not constitute an eligibility decision or an application submission.
- The JEV assessment path uses Gemini only to compare explicit student fields with current authoritative evidence. It returns `NEEDS_REVIEW` or `UNKNOWN` when evidence is not authoritative; it does not predict admission outcomes.
- For a university with a verified HTTPS application portal, Copilot can prepare an authenticated student-controlled handoff. The optional Chrome/Edge Portal Bridge extension can fill clearly matched visible text fields after the student reviews and selects each mapping. It never fills credentials, OTPs, CAPTCHA, file uploads, or payment fields, and never submits forms. See `browser-extension/README.md` for installation.

## Data integrity and limitations

- Seeded illustrative university, scholarship, application, pathway, and dashboard records have been removed from the student-facing data and empty development repositories. No fictional records should be represented as real opportunities.
- Empty development adapters and deterministic/test fixtures remain in the codebase for development and tests. They are not verified external data and must not be presented as authoritative decisions.
- University portal automation is not universally connected. The current browser bridge provides heuristic field matching for common visible form controls; complex portals, embedded frames, custom widgets, document uploads, and portal-specific declarations still require manual handling. The student must review all values and complete final submission on the official site.
- Only current, authoritative, verified evidence can support an admissions decision. Missing, stale, conflicting, or unverified evidence requires review.

## Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the app.

## Checks

```bash
npm run lint
npx tsc --noEmit
npm run build
node --experimental-strip-types --test services/application-copilot.test.mjs
```

## Persistence

The persistence layer uses Drizzle ORM with PostgreSQL (`postgres` driver). The application does not seed fictional records. An empty database remains empty until sourced records are explicitly imported. University, requirement, scholarship, deadline, contact, and evidence records retain source references and verification states.

Database-backed profile, application, and Copilot access requires an authenticated Better Auth session. Profile ownership comes from the server-side session identity; legacy profile rows remain unowned until explicitly associated and are never assigned to a new account automatically. The editable profile API accepts only supported profile fields and ignores client-supplied identity and ownership fields. Profile, application, and Copilot JSON writes are bounded. Connection/query failures return an unavailable response rather than silently substituting mock data.

Authentication requires PostgreSQL and `BETTER_AUTH_SECRET` in the process environment. For deployments outside Codespaces, configure `BETTER_AUTH_URL` to the exact public application origin, including scheme and host but no path. Never set a wildcard or arbitrary trusted origin, and do not commit `BETTER_AUTH_SECRET`, database credentials, Gemini keys, OpenAlex keys, or `CRON_SECRET`. Production catalogue sync requires encrypted `CRON_SECRET` and `OPENALEX_API_KEY` environment variables. Vercel Cron invokes `/api/universities/sync` daily using the `Authorization: Bearer <CRON_SECRET>` header.

Migrations are stored in `drizzle/`. The OpenAlex catalogue sync adds `drizzle/0006_institution_catalogue_sync.sql`; grounded university research caching adds `drizzle/0007_university_research_reports.sql`. Configure `DATABASE_URL` in the process environment, then run:

```bash
npm run db:generate
npm run db:migrate
```

## Main routes

- `/` - Dashboard
- `/universities` - Live global university/institution directory and budget calculator
- `/scholarships` - Scholarship workspace
- `/pathways` - Transfer pathway planner
- `/applications` - Application tracker
- `/application-copilot` - Application preparation, Gemini writing drafts, verified-portal handoff, and student-reported submission status
- `/profile` - Student profile


### OpenAlex catalogue import schedule

The Vercel Hobby plan runs the catalogue sync once daily. Each run is bounded to five OpenAlex pages (up to 500 records) and persists its cursor after each page, so it resumes on the next scheduled run. The first full import can take multiple days; the directory continues to use live OpenAlex search until the initial import has completed. After initialization, searches use PostgreSQL while the daily refresh continues in the background.
