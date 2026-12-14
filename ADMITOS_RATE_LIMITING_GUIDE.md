# AdmitOS Rate Limiting Guide

## Architecture

The Next.js proxy applies IP buckets before API route handlers execute. Authenticated routes add a server-derived user bucket after verifying the Better Auth session. The same policy module supports both buckets and sends one consistent 429 response.

The Upstash implementation uses sliding windows for application routes and fixed-counter secondary storage for Better Auth where supported.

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
4. Confirm protected requests return 429 and include `Retry-After`.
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
| auth, otp, oauth, mail_sync, mail_send, ai | Fail closed with 503 for missing infrastructure, or 429 after infrastructure limit rejection |
| mutation | Allow degraded requests and log infrastructure failure |

The provider outage path is logged without secrets or request bodies.
