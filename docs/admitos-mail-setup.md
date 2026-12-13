# Admitos Mail setup

Admitos Mail currently supports Google/Gmail. Outlook support is deferred until Gmail is tested end-to-end.

## Required environment variables

Add these to local `.env.local` and the relevant Vercel environments. Never commit real values.

```dotenv
NEXT_PUBLIC_APP_URL=https://your-admitos-domain.example
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
MAIL_TOKEN_ENCRYPTION_KEY=
GEMINI_API_KEY=
ADMITOS_MAIL_MODEL=gemini-3.5-flash-lite
```

The mail drafting endpoint calls Google's Gemini Interactions API server-side using the existing `GEMINI_API_KEY`. Keep this key server-only: do not prefix it with `NEXT_PUBLIC_` or expose it to browser code. The default model is `gemini-3.5-flash-lite`; set `ADMITOS_MAIL_MODEL` only to a model supported by the Interactions API and enabled for your Gemini API key. The endpoint sets `store: false` because prompts contain private email content.

Generate a 32-byte encryption key with:

```bash
openssl rand -base64 32
```

Use a stable key in every deployment environment. Changing it makes previously encrypted Google credentials unreadable, so connected users will need to reconnect. Keep this key separate from Better Auth's secret.

## Google Cloud OAuth setup

1. Create/select a Google Cloud project and enable the Gmail API.
2. Configure the OAuth consent screen with product name, support contact and privacy policy.
3. Create an OAuth 2.0 Web application client.
4. Add this exact authorized redirect URI: `https://your-admitos-domain.example/api/mail/google/callback`.
5. Add OAuth scopes `https://www.googleapis.com/auth/gmail.readonly` and `https://www.googleapis.com/auth/gmail.send`.
6. Add test users while the OAuth app is in testing. Complete Google's verification requirements before public launch.

The requested Gmail scopes are sensitive/restricted and may require verification and a security assessment depending on Google's review. Do not describe the integration as production-ready until that review is complete.

## Preview deployment variables

For the `feature/admitos-mail-foundation` Preview branch, configure:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GEMINI_API_KEY` (reuse the existing Gemini key; keep it server-only)
- A valid `DATABASE_URL`
- A non-empty `BETTER_AUTH_SECRET`

The branch Preview also needs `MAIL_TOKEN_ENCRYPTION_KEY`, `NEXT_PUBLIC_APP_URL`, `BETTER_AUTH_URL` and `ADMITOS_MAIL_MODEL=gemini-3.5-flash-lite`. The canonical preview OAuth origin is `https://admitos-git-feature-admitos-mail-foundation-b426.vercel.app`.

## Database

Apply the additive migration against the Preview database after configuring `DATABASE_URL`:

```bash
# From the repository root; keep .env.local out of Git.
npx vercel link --project admitos
npx vercel env pull .env.local --environment=preview
npm run db:migrate
```

Check the output for a successful application of `0003_admitos_mail`. Do not run the migration against production until the Gmail preview has been tested and a production database backup is available.

Migration: `drizzle/0003_admitos_mail.sql`.

## Routes

- `/mail` - Mail workspace
- `GET /api/mail/google/connect` - start Google OAuth (authenticated)
- `GET /api/mail/google/callback` - validate state, exchange code and save encrypted credentials
- `GET /api/mail/accounts` - list connected account metadata
- `DELETE /api/mail/accounts/:accountId` - disconnect an account
- `POST /api/mail/sync` - import recent inbox conversations and message text
- `GET /api/mail/threads` and `GET /api/mail/threads/:threadId` - list and read conversations
- `POST /api/mail/threads/:threadId/draft` - generate and persist a Gemini Interactions API reply suggestion
- `PATCH /api/mail/drafts/:draftId` - edit a draft
- `POST /api/mail/drafts/:draftId/send` - send the explicitly reviewed draft

## Security and launch checklist

- OAuth state is signed, tied to the authenticated user, stored in a short-lived HttpOnly cookie, and checked again in the callback.
- Google access and refresh tokens are encrypted at rest with AES-256-GCM. Synced message bodies and reply drafts are also encrypted at rest; tokens and message bodies are never returned from database queries without server-side decryption.
- Every mailbox, thread and draft query is scoped to the authenticated owner.
- Gemini requests use the Interactions API with `store: false`; generated text is untrusted draft content. The student must review and explicitly confirm sending.
- Disconnecting a mailbox best-effort revokes its Google OAuth token, then deletes its account, imported messages, threads and drafts through cascading foreign keys.
- Configure a privacy policy, retention/deletion workflow, abuse controls, rate limits, monitoring and an approved Google OAuth consent screen before public launch.
- Initial sync imports the latest 30 inbox threads when the user presses Sync. Add provider push notifications, pagination and incremental history sync before scaling.

## Admitos Agent foundation

The first Agent foundation adds a persistent, authenticated chat at `/mail/agent` and a server-side endpoint at `POST /api/mail/agent/chat`. It uses the saved student profile as context, keeps chat content encrypted at rest, and uses Gemini Interactions with `store: false`. When a message asks for current university/contact research, the endpoint enables Gemini's built-in Google Search tool and returns available URL citations.

The additive migration `drizzle/0004_admitos_agent.sql` creates private agent conversations/messages, campaign and recipient records, and activity-event storage. **Do not apply this migration to Production yet.** Apply it only to the isolated Preview database after confirming that Preview's `DATABASE_URL` does not point to Production. The campaign tables are persistence foundations; campaign orchestration, durable batch execution, contact verification workflows, and reply/follow-up automation remain separate implementation stages and must be validated before any sending is enabled.

The agent chat endpoint does not send email or perform external account changes. It may research and plan, but it must not claim that campaigns or emails have been sent. Bulk outreach must use individually relevant institutional contacts, source-backed verification, suppression/opt-out checks, duplicate prevention, and the sending provider's actual limits. Gmail sending limits are enforced by Google and are not bypassable; review Google's current [Gmail sending limits](https://support.google.com/mail/answer/22839) and [sender guidelines](https://support.google.com/mail/answer/81126) before enabling large campaigns.
