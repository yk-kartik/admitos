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

## Phase 3 Operational Hardening

- Protected API handlers apply trusted-IP rate limits before session lookup and pass the resolved identity to service handlers to avoid repeat authentication lookups. Deployments behind a non-Vercel proxy can explicitly configure `TRUSTED_PROXY_IP_HEADER`; untrusted forwarding headers are not implicitly accepted.
- Cron handlers share constant-time bearer verification and use configurable academic-year settings. Catalogue enrichment validates HTTPS redirects, official hostnames, and public DNS addresses before following bounded redirect chains; failed catalogue URLs are retried and eventually quarantined.
- OpenAlex institution imagery is persisted in the catalogue rather than fetched during user searches. Wikimedia errors are returned as uncached service errors. Migration `0020` adds the missing application/catalogue fields, referral reward constraint, and trigram search index.
- Account-retention processing anonymizes financially linked accounts when restrictive ledger rows prevent hard deletion. OAuth fetches have timeouts. Purpose-separated cryptographic keys are derived for auth, mail state, and admin 2FA, with a legacy decryption path for existing TOTP ciphertext.
- Production CSP uses a per-request nonce forwarded to Next.js rendering and returned to the browser; development retains the framework-required inline/eval allowances. Cashfree and Turnstile origins are explicitly listed.
- The full repository lint command is a blocking GitHub Actions step. `.npmrc` was removed after `npm ci --legacy-peer-deps=false --no-audit --no-fund` completed successfully; npm emitted peer-override warnings because the configured ESLint 10 release is newer than the peer range declared by several ESLint 9 plugins.
- Environment examples use placeholders only. `NODE_ENV` is documented as Next.js-managed, and `package-lock.json` is intentionally excluded from the Phase 3 changes.

## Verification Status

Phase 3 local verification:
- `npm run lint` passed.
- `npx tsc --noEmit` passed.
- `npm test` passed all 141 tests.
- `npm run build` passed; Next.js generated all 70 static pages/routes successfully.
- `npx drizzle-kit check` passed.
- `npm ci --legacy-peer-deps=false --no-audit --no-fund` completed successfully.
- No `CREATE TABLE` statements remain under `app/`; statically referenced `process.env.*` variables are documented in `.env.example` (including Next.js-managed `NODE_ENV`).

Production verification is intentionally not performed here. Migration `0020` has not been applied to Neon, and no Vercel deployment was triggered. Live Upstash behavior, live provider integrations, and production proxy configuration still require verification in their respective controlled environments.
