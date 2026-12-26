# AdmitOS Production Hardening — Implementation Matrix

Baseline inspected: `main` at `18d7b480b9c6275937e4c8f357a8edc6a5ad6dfb` (2026-12-26).

This document distinguishes code changes from managed-platform configuration. A code path is not considered operational until its external service is configured and the deployed behaviour is verified.

## Architecture baseline

- Next.js 16.5.1 App Router, React 19, TypeScript.
- Vercel Functions and Cron; Neon PostgreSQL through Drizzle/postgres-js.
- Better Auth with database-backed sessions; Gmail OAuth, Gemini, Resend.
- Upstash Redis client and rate-limit packages were already dependencies, and Upstash environment names were already in `.env.example`; the live Vercel project currently has no `UPSTASH_REDIS_REST_URL` or `UPSTASH_REDIS_REST_TOKEN` environment entries.
- Existing tests run with Node's test runner; GitHub Actions already runs tests and TypeScript checks.

## Performance — 7 improvements

| # | Requirement | Current state and change | Status |
|---|---|---|---|
| 1 | Redis caching | Added a server-only shared Redis client and TTL cache. The global university-course endpoint caches pages for 5 minutes. It degrades to no shared cache if Redis is not configured. | Implemented; Redis setup required |
| 2 | API pagination | University directory already uses 50-record cursor pages. Added bounded 1–100 course pages with cursors to the global-courses API. Other endpoints still need endpoint-by-endpoint pagination. | Partial |
| 3 | Brotli compression | Vercel's edge handles supported Brotli/gzip response compression; no duplicate application compressor was added. | Platform-provided |
| 4 | Lazy-load images | Gallery images now use Next Image with lazy loading; the profile hero remains eager. | Implemented |
| 5 | N+1 queries | Mail thread listing now uses one bounded joined query instead of querying each mailbox separately. | Implemented |
| 6 | WebP conversion | Next Image is configured to negotiate AVIF/WebP and cache optimized variants; originals are not destructively rewritten. | Implemented |
| 7 | Debounced search | Global directory text search now waits 350 ms after typing; Enter/Search still works immediately. | Implemented |

## Security — 6 improvements

| # | Requirement | Current state and change | Status |
|---|---|---|---|
| 8 | Server-only secrets | Database/auth modules are server-only; provider keys are read in route/server modules. Do not prefix secrets with `NEXT_PUBLIC_`. | Existing; continue secret scan |
| 9 | Rate limiting | Added shared Upstash sliding-window limits for production IP/user buckets, with Neon as fallback. Email/password sign-in uses the existing five-failed-attempt counter and reset flow, so successful logins are not throttled by shared IPs; other auth endpoints are proxy-limited. | Implemented; configure Redis |
| 10 | Argon2id | Better Auth currently uses its default scrypt hashing. A direct switch would lock out existing scrypt accounts unless a dual-verifier/rehash migration is shipped. No unsafe hash switch was made. | Blocked on safe password migration |
| 11 | Secure cookies | Explicit production Secure, HttpOnly and SameSite=Lax defaults are configured in Better Auth. | Implemented |
| 12 | SQL injection | Drizzle query builders and parameterized `sql` template interpolation are used for database inputs. Continue rejecting raw concatenated SQL. | Existing; audit all future queries |
| 13 | RBAC | Added Admin > Editor > Viewer > Student role resolution. Community moderation is viewable by staff, Viewer cannot mutate, Editor can moderate, and payment operations remain Admin-only. Admin/Editor/Viewer access still requires authenticator verification. | Implemented; assign role emails |

## Reliability — 7 improvements

| # | Requirement | Current state and change | Status |
|---|---|---|---|
| 14 | Automated rollbacks | No automatic rollback controller is enabled. Vercel can roll back deployments, but a health-check policy and protected rollback credential must be configured first. | Manual Vercel/GitHub setup |
| 15 | p95 API latency | Vercel observability is available, but no application p95 SLO/alert is configured in code. | Monitoring configuration required |
| 16 | Strict API timeouts | Added a bounded fetch helper and applied it to Google OAuth/Gmail requests. Existing Turnstile, OpenAlex and currency calls already have explicit timeouts. Remaining outbound integrations need review. | Partial |
| 17 | Database backups | Neon owns database backup/PITR capabilities according to the selected plan; this repository cannot enable or verify the account's retention policy. | Manual Neon configuration and restore test |
| 18 | OpenTelemetry tracing | No app-level OpenTelemetry SDK/exporter is installed. Vercel trace inspection is available, but distributed spans/export destinations are not configured. | Instrumentation/provider setup required |
| 19 | Integration tests | Existing service/API tests remain; added RBAC role tests to CI; lint remains a release check until the existing repository baseline is confirmed clean. Browser-level E2E coverage of real auth/payment/mail flows is not yet present. | Partial |
| 20 | Structured logging | Added timestamped JSON logger and applied it to cache/rate-limit diagnostics. Remaining `console.*` calls should be migrated incrementally with redaction. | Partial |

## UI/UX — 6 improvements

| # | Requirement | Current state and change | Status |
|---|---|---|---|
| 21 | Responsive layouts | Existing mobile/tablet breakpoints remain. Skeletons include compact mobile styling; full route-by-route responsive QA remains. | Partial |
| 22 | Page transitions | Added progressive CSS View Transitions with reduced-motion handling. Unsupported browsers retain normal navigation. | Implemented |
| 23 | Skeleton loaders | Added reserved-height skeleton cards for global university search rather than a blank/spinner-only state. | Implemented for directory; extend to other data screens |
| 24 | Empty states | Existing directory/profile empty states remain; many already explain missing sourced information. Each authenticated screen still needs an actionable-state review. | Partial |
| 25 | Optimistic updates | No global optimistic mutation framework was added; each mutation needs rollback/error semantics and conflict handling. | Not implemented |
| 26 | CLS prevention | Next Image width/height/sizes and fixed skeleton geometry reserve layout space for the profile gallery and directory. Other media/widgets need review. | Partial |

## Scalability — 6 improvements

| # | Requirement | Current state and change | Status |
|---|---|---|---|
| 27 | Background job queues | Existing Vercel Cron handles scheduled sync/retention. Mail sends and other long tasks are still request-driven; no durable general-purpose queue has been provisioned. | Queue provider required |
| 28 | Horizontal scaling | App state is primarily in Neon/Better Auth; shared Redis is used when configured. Per-process memory fallbacks are development-only. Vercel Functions scale horizontally. | Platform-ready; Redis config required |
| 29 | Load balancing | Vercel's global edge/network and function routing provide managed distribution. No separate load balancer should be added without a non-Vercel origin. | Platform-provided |
| 30 | Circuit breakers | Added a Redis-backed shared circuit breaker around Gmail API calls; when Redis is absent, the wrapper fails open and does not provide cross-instance protection. | Implemented for Gmail; Redis required |
| 31 | Idempotency keys | Payment report creation and Gmail send still need durable idempotency records/provider reconciliation. Do not treat retries as safe until a DB migration and client keys ship. | Migration and provider workflow required |
| 32 | Stateless servers | Better Auth sessions are persisted in Neon; shared rate-limit/cache state is Redis when configured. No sticky sessions are required. | Existing; Redis config required |

## Manual setup required before calling this production-ready

1. **Upstash Redis:** create a Redis REST database and add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to Vercel Production, Preview and Development. These names are not currently present in the live project environment list. Do not paste values into chat.
2. **RBAC:** set `ADMITOS_EDITOR_EMAILS` and `ADMITOS_VIEWER_EMAILS` in Vercel. `ADMITOS_ADMIN_EMAILS` already exists. Use comma-separated verified staff emails; Admin remains the only role allowed to review payments.
3. **Neon:** verify point-in-time recovery/backup retention for the production database and perform a restore drill to a separate temporary branch. Never run a restore against the live branch as a test.
4. **Vercel observability:** configure p95 latency and error-rate alerts for API functions, and retain request IDs for trace correlation.
5. **Automated rollback:** configure a protected GitHub Actions/Vercel deployment environment, a least-privilege `VERCEL_TOKEN` secret, project/org IDs, a production health check, and a tested rollback action. Keep the token out of source and logs.
6. **OpenTelemetry:** select an OTLP-compatible provider and configure its endpoint/headers as encrypted Vercel environment variables before adding an exporter.
7. **Background jobs:** select and provision a durable queue (Vercel Queues or an approved managed queue), then move mail sending/document processing into retryable jobs. Keep user-visible status in Neon.
8. **Argon2id:** implement legacy scrypt verification plus rehash-on-success, add the reviewed Argon2 package and regenerate the npm lockfile, then test existing-account login/reset before enabling Argon2id for new passwords.
9. **Idempotency:** add a migration for a unique `(user_id, scope, idempotency_key)` store, persist request hashes/results, and require keys on payment and email-send actions. Reconcile ambiguous provider timeouts before retrying.
10. **E2E:** add Playwright/browser tests with isolated test accounts and safe provider mocks; never use real payment or student data for CI.

## Release guardrails

- Run `npm test`, `npm run lint`, `npx tsc --noEmit`, and a production build before release.
- Apply database migrations in a controlled step before code that depends on them.
- Test login, password reset, OTP, Google OAuth, community moderation roles, payment reporting, mail send idempotency, and global university/course pagination.
- Check p95 latency, error rates, Redis hit rate, Neon connections, and queue retry/dead-letter counts after rollout.
- Do not mark the system fully production-ready until every partial/manual item above has verified evidence.
