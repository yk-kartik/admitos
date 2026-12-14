# AdmitOS Rate Limiting Guide

## Architecture

The Next.js proxy applies a broad IP bucket to API endpoints that do not already enforce a stricter route-level policy. Sensitive route handlers apply policy-specific IP and authenticated-user buckets after verifying the Better Auth session. Better Auth auth routes receive a separate fail-closed proxy IP bucket plus Better Auth’s own per-endpoint counters. This separation avoids counting the same request twice against the same bucket.

The Upstash implementation uses sliding windows for application routes. Better Auth secondary-storage `getAndDelete` and `increment` operations use atomic Redis scripts so concurrent requests cannot race between reading/deleting or incrementing/setting expiry.

## Environment Variables

```text
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

These are server-only credentials. Both must be set for production distributed limiting.

Optional policy variables use `ADMITOS_RATE_LIMIT_<POLICY>_MAX` and `ADMITOS_RATE_LIMIT_<POLICY>_WINDOW_SECONDS` for `AUTH`, `OTP`, `OAUTH`, `MAIL_SYNC`, `MAIL_SEND`, `AI`, `MUTATION`, and `GENERAL`.

## Local Development

Without Upstash credentials, development uses a bounded process-local bucket. This is for local behavior and tests only. Restarting the process resets it and it is not shared across instances.

## Provider Setup

1. Create an Upstash Redis database.
2. Add only the REST URL and REST token to Vercel server-side environment variables.
3. Redeploy Preview or Production.
4. Confirm requests exceeding a configured limit return 429 and include `Retry-After`. If required Redis infrastructure is unavailable for a fail-closed policy, expect 503 with `RATE_LIMITER_UNAVAILABLE`.
5. Monitor Upstash usage and application logs.

Do not place the REST token in `NEXT_PUBLIC_*` variables or source control.

## Identifier Handling

- Production trusts only Vercel's platform-provided forwarding header.
- Direct or local traffic with no trusted forwarding header uses `unknown`/`local` as appropriate.
- Authenticated user identifiers come only from `getAuthenticatedIdentity`, never from request bodies or query parameters.
- Malformed or excessively long user IDs are ignored and the IP bucket still applies.

## Failure Behavior

| Policy category | Missing Redis or provider failure |
|---|---|
| auth, otp, oauth, mail_sync, mail_send, ai | Fail closed with 503 when Redis is unavailable, or 429 when a configured limit is exceeded |
| mutation | Allow degraded requests and log infrastructure failure |

The provider outage path is logged without secrets or request bodies.


## Proxy coverage note

The proxy applies the `general` IP policy to API routes without a stricter route-level limiter. Routes with explicit policy enforcement are excluded from that proxy bucket to prevent double-counting. The Better Auth catch-all route receives an external fail-closed IP policy in the proxy in addition to Better Auth’s own per-endpoint counters and optional shared secondary storage. Route-level policies derive user IDs only from verified Better Auth sessions.
