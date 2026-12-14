# AdmitOS Security Hardening Report

## Chosen Infrastructure

AdmitOS uses Upstash Redis with `@upstash/ratelimit` for production distributed rate limiting. The REST Redis client is compatible with serverless Next.js deployments and avoids a separately managed Redis process. Upstash has an inexpensive starting tier, low operational overhead, and shared state across Vercel instances.

This is not an in-memory-only production solution. In local development, a process-local bucket is used for convenient testing. In production, missing credentials or provider failures follow a per-policy fail-safe strategy.

## Implemented Protections

- Central reusable typed policy module in `lib/rate-limit.ts`.
- Next.js proxy coverage for `/api/*` routes.
- Separate IP and authenticated-user buckets.
- Trusted Vercel `x-vercel-forwarded-for` parsing; forwarding headers are not trusted in normal direct/local handling.
- Malformed and missing client identifiers use a safe shared or unknown bucket rather than a client-controlled value.
- Consistent 429 JSON responses with `Retry-After` and rate-limit headers.
- Sensitive endpoints fail closed when shared infrastructure is unavailable.
- Non-critical mutation and general API degradation is allow-with-warning.
- Better Auth rate limiting is enabled and configured to use Upstash secondary storage when credentials exist.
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

## Verification Status

Verified in this session:
- TypeScript and ESLint checks
- New unit tests for limit, 429, retry, IP/user separation, malformed identifiers, concurrent requests, missing credentials, and failure modes
- Route and provider integrations compile

Not verified:
- Live Upstash provider behavior
- Live Gmail OAuth or mail send/sync
- Live Gemini provider behavior
- Production database migrations

## Remaining Security Work

- Configure the two Upstash environment variables in a dedicated Preview/Production environment.
- Review live Upstash metrics and adjust limits from real usage.
- Exercise live password reset, OTP, OAuth, mail send, and AI flows only in a safe test environment.
