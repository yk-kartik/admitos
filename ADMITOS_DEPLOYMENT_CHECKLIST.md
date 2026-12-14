# AdmitOS Deployment Checklist

## Environment Variables

Configure these variables by name only; never commit values:

- `DATABASE_URL`
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `RESEND_API_KEY`
- `GEMINI_API_KEY`
- `ADMITOS_MAIL_MODEL`
- `MAIL_TOKEN_ENCRYPTION_KEY`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `NEXT_PUBLIC_APP_URL`
- `CODESPACE_NAME`
- `GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN`
- `PORT`
- `VERCEL_URL`
- `VERCEL_BRANCH_URL`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- Optional `ADMITOS_RATE_LIMIT_*` policy variables

## Authentication

- Confirm persistent auth has both `DATABASE_URL` and `BETTER_AUTH_SECRET`
- Set `BETTER_AUTH_URL` to the exact HTTPS public origin outside Codespaces
- Do not add wildcard trusted origins
- In production, verify HTTPS cookies, sign-in, sign-out, password reset, email verification, and session invalidation
- Verify Google and Gmail OAuth redirect URIs exactly match the configured callback route

## Database

- Review migrations in `drizzle/` before deployment
- Generate or apply migrations only against the target environment through the existing Drizzle scripts
- Do not run production migrations without explicit authorization
- Verify foreign-key cascade/restrict behavior and required indexes

## Email

- Confirm the Resend sender/domain configuration outside the repository
- Confirm Gmail OAuth credentials and requested scopes
- Verify `MAIL_TOKEN_ENCRYPTION_KEY` is stable across deployments
- Never use real email accounts or send test mail during automated validation

## Security

- Confirm CSP and security headers in the deployed environment
- Verify secrets are server-only
- Verify private profile, application, copilot, mail, and agent routes remain authenticated
- Configure Upstash Redis credentials in the target environment
- Confirm sensitive endpoints fail closed when credentials are intentionally absent in a non-production safety test
- Verify 429 responses include `Retry-After` and do not expose provider details

## Build and Deployment

- Run `npm run lint`
- Run `npx tsc --noEmit`
- Run `npm run build`
- Run the supported test commands
- Verify static and dynamic routes after deployment
- Confirm no environment values appear in browser bundles or logs

## Rollback

- Retain the previous deployment and database migration state
- Roll back application code first if a feature regression occurs
- Do not roll back additive migrations unless independently validated
- Revoke or rotate exposed credentials rather than rewriting Git history
