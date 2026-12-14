# AdmitOS Security Hardening Report

## Chosen Infrastructure

AdmitOS uses Upstash Redis with `@upstash/ratelimit` for production distributed rate limiting. The REST Redis client is compatible with serverless Next.js deployments and avoids a separately managed Redis process. Upstash has an inexpensive starting tier, low operational overhead, and shared state across Vercel instances.

This is not an in-memory-only production solution. In local development, a process-local bucket is used for convenient testing. In production, missing credentials or provider failures follow a per-policy fail-safe strategy.

## Implemented Protections

- Central reusable typed policy module in `lib/rate-limit.ts`.
- Next.js proxy general-IP coverage for API routes without stricter route-level limits; explicitly limited handlers avoid duplicate counting; Better Auth endpoints receive an external fail-closed IP guard alongside built-in counters.
- Separate IP and authenticated-user buckets.
- Trusted Vercel `x-vercel-forwarded-for` parsing; forwarding headers are not trusted in normal direct/local handling.
- Malformed and missing client identifiers use a safe shared or unknown bucket rather than a client-controlled value.
- Distinct 429 limit-exceeded and 503 fail-closed infrastructure responses, with `Retry-After`, no-store, and rate-limit headers.
- Sensitive endpoints fail closed when shared infrastructure is unavailable.
- Non-critical mutation and general API degradation is allow-with-warning.
- Better Auth rate limiting is enabled and uses Upstash secondary storage only when both a valid HTTPS REST URL and token are configured; secondary-storage read/delete and increment/expiry operations are atomic.
- Existing Better Auth session, ownership, OAuth state, and encryption checks remain in place.

## Protected Endpoint Categories

| Category | Policies | Representative endpoints |
|---|---|---|
| Authentication | `auth` / `otp` | Better Auth sign-in, sign-up, password reset, verification, and email OTP routes |
| Gmail OAuth | `oauth` | Gmail connect and callback |
| Mail synchronization | `mail_sync` | Mail sync |
| Mail sending | `mail_send` | Draft send |
| AI providers | `ai` | Advisor, application copilot, mail drafting, AdmitOS Agent |
| User mutations | `mutation` | Profile, applications, drafts, mailbox disconnect |

## Default Policies

| Policy | Default limit | Window |
|---|---:|---:|
| auth | 10 | 10 minutes |
| otp | 3 | 1 minute |
| oauth | 10 | 10 minutes |
| mail_sync | 10 | 1 hour |
| mail_send | 10 | 1 hour |
| ai | 20 | 1 hour |
| mutation | 120 | 1 hour |
| general | 300 | 1 hour |

## Failure Behavior

Production has no silent unlimited sensitive-path behavior. Authentication, OTP, OAuth, mail sync/send, and AI fail closed if Redis credentials are missing or Upstash rejects a request. Mutations degrade only for non-critical API flooding protection. Local development uses bounded process-local buckets and cannot be treated as distributed protection.

## Verification Status (follow-up source audit)

Verified in the available review environment:
- Reviewed every API route file and the rate-limit, proxy, and Better Auth integration.
- 10/10 focused rate-limit unit tests passed using temporary local stubs for the Upstash SDK imports; these tests exercise local/failure-mode logic, not live Redis behavior.
- 102/104 tests in the full service suite passed. Two suites could not load because the uploaded archive excludes `node_modules` and dependency installation timed out in this environment (`@google/genai` and `drizzle-orm` were unavailable).
- ZIP contents and source changes were inspected; no live credentials were supplied or used.

Not verified in this environment:
- TypeScript, ESLint, or production build (dependencies could not be installed).
- Live Upstash atomic-script behavior or real distributed limits.
- Live Gmail OAuth, mail send/sync, Gemini, or production database behavior.
- Production Vercel proxy behavior and environment configuration.

The earlier audit report's claims of successful build/lint/type checks are not re-asserted by this follow-up review; rerun those checks in the fully provisioned Codespace before merging or deploying.

## Remaining Security Work

- Configure the two Upstash environment variables in a dedicated Preview/Production environment.
- Review live Upstash metrics and adjust limits from real usage.
- Exercise live password reset, OTP, OAuth, mail send, and AI flows only in a safe test environment.
