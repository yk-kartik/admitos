# Admitos Mail setup

Admitos Mail currently supports Google/Gmail. Outlook support is deferred until Gmail is tested end-to-end.

## Required environment variables

Add these to your local `.env.local` and production environment. Never commit real values.

```dotenv
NEXT_PUBLIC_APP_URL=https://your-admitos-domain.example
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
MAIL_TOKEN_ENCRYPTION_KEY=
OPENAI_API_KEY=
ADMITOS_MAIL_MODEL=gpt-4.1-mini
```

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

## Database

Apply the additive migration after configuring `DATABASE_URL`:

```bash
npm run db:migrate
```

Migration: `drizzle/0003_admitos_mail.sql`.

## Routes

- `/mail` - Mail workspace
- `GET /api/mail/google/connect` - start Google OAuth (authenticated)
- `GET /api/mail/google/callback` - validate state, exchange code and save encrypted credentials
- `GET /api/mail/accounts` - list connected account metadata
- `DELETE /api/mail/accounts/:accountId` - disconnect an account
- `POST /api/mail/sync` - import recent inbox conversations and message text
- `GET /api/mail/threads` and `GET /api/mail/threads/:threadId` - list and read conversations
- `POST /api/mail/threads/:threadId/draft` - generate and persist an AI reply suggestion
- `PATCH /api/mail/drafts/:draftId` - edit a draft
- `POST /api/mail/drafts/:draftId/send` - send the explicitly reviewed draft

## Security and launch checklist

- OAuth state is signed, tied to the authenticated user, stored in a short-lived HttpOnly cookie, and checked again in the callback.
- Google access and refresh tokens are encrypted at rest with AES-256-GCM. Synced message bodies and reply drafts are also encrypted at rest; tokens and message bodies are never returned from database queries without server-side decryption.
- Every mailbox, thread and draft query is scoped to the authenticated owner.
- AI output is untrusted draft content. The student must review and explicitly confirm sending.
- Disconnecting a mailbox best-effort revokes its Google OAuth token, then deletes its account, imported messages, threads and drafts through cascading foreign keys.
- Configure a privacy policy, retention/deletion workflow, abuse controls, rate limits, monitoring and an approved Google OAuth consent screen before public launch.
- Initial sync imports the latest 30 inbox threads when the user presses Sync. Add provider push notifications, pagination and incremental history sync before scaling.
