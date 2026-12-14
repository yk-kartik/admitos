# AdmitOS Fix Log

## FIX-001: Mail page initial refresh lint failure

- Problem: The initial mail refresh effect triggered synchronous state updates through `refresh`.
- Root cause: The effect called an async callback that immediately set loading/error state.
- Files changed:
  - `app/mail/page.tsx`
- Implementation: Deferred the initial refresh to a zero-delay timeout and replaced internal `window.location.href` navigation with the Next.js router.
- Security or functional impact: No security behavior changed; it improves React effect correctness and lint reliability.
- Tests: `npm run lint`, `npx tsc --noEmit`, `npm run build`
- Validation: Lint passes with no warnings or errors.

## FIX-002: OAuth state cookie signature verification

- Problem: The Gmail OAuth callback verified the value signature and payload cookie equality but did not verify that the cookie signature also matched the HMAC.
- Root cause: The verification helper compared the cookie payload but left the cookie signature unvalidated.
- Files changed:
  - `lib/mail-state.ts`
- Implementation: Added constant-time verification for both the query-string and cookie signatures.
- Security or functional impact: Strengthens CSRF/state integrity for Gmail account connection.
- Tests: Existing auth-origin tests plus TypeScript, lint, and build checks.
- Validation: Implementation compiles and builds.

## FIX-003: Missing conversation deletion

- Problem: The Agent displayed saved conversation history but had no route or UI for deleting a conversation.
- Root cause: The chat API implemented list/read/create operations only.
- Files changed:
  - `app/api/mail/agent/chat/route.ts`
  - `app/mail/agent/page.tsx`
- Implementation: Added an owner-scoped `DELETE` route using the session user and a destructive cascade through the Drizzle conversation foreign key. Added a confirmed delete control and state cleanup in the UI.
- Security or functional impact: Prevents cross-user deletion and completes local conversation-management behavior.
- Tests: TypeScript, lint, and production build.
- Validation: Route and UI compile; live database deletion was not executed.

## FIX-004: Dead imports

- Problem: Mail callback and sync routes retained unused imports.
- Root cause: Imports remained after route implementations changed.
- Files changed:
  - `app/api/mail/google/callback/route.ts`
  - `app/api/mail/sync/route.ts`
- Implementation: Removed unused Drizzle and schema imports.
- Security or functional impact: Maintenance-only cleanup.
- Tests: `npm run lint`
- Validation: Lint passes.

## FIX-005: Distributed rate limiting

- Problem: Sensitive authentication, Gmail, AI, mail, and mutation routes had no shared distributed limit.
- Root cause: Better Auth used memory/10-second defaults and application routes had no reusable limiter.
- Files changed:
  - `lib/rate-limit.ts`
  - `proxy.ts`
  - Sensitive API route handlers
  - `lib/auth.ts`
  - `.env.example`
- Implementation: Added Upstash Redis and `@upstash/ratelimit`, separate endpoint policies, trusted Vercel IP parsing, IP and server-session user buckets, consistent 429 responses, Retry-After headers, and fail-safe behavior. Added Better Auth secondary storage and custom auth rules.
- Security impact: Credential, OTP, OAuth, mail, AI, and mutation abuse now receive IP and account controls. Missing production credentials fail closed for abuse-prone categories.
- Tests: Added 8 Node tests covering limits, IP/user separation, malformed identifiers, concurrent requests, 429s, missing credentials, and failure modes.
- Validation: TypeScript, lint, focused tests, and the full suite/build are to be rerun before completion.

## FIX-006: Rebase recovery and auth configuration syntax

- Problem: The interrupted replay of the `5c40b7a` and `6e4faf1` work left `lib/auth.ts` conflicted, and the resolved version had a missing object-closing brace.
- Root cause: The distributed-rate-limit resolution was merged with email/password configuration without preserving the complete object structure.
- Files changed:
  - `lib/auth.ts`
- Implementation: Completed the rebase onto `bb3f478`, preserved email/password verification and distributed Better Auth storage/rate limits, and closed the `emailAndPassword` configuration object.
- Security or functional impact: Restores successful authentication module compilation while retaining required email verification and rate-limit behavior.
- Tests: `npx tsc --noEmit --pretty false`, `npm run lint`, `npm test`, and `npm run build`.
- Validation: TypeScript, lint, all 123 Node tests, and the production build pass. The untracked `y` file was identified as a captured ANSI-colored package diff and removed.
