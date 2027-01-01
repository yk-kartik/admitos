import "server-only";
import { createHmac } from "node:crypto";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins/email-otp";
import { getDatabase } from "@/db/client";
import { resolveAuthOrigin } from "@/lib/auth-origin";
import { createOTPEmailSender } from "@/lib/auth-email";
import {
  authAccounts,
  authFailedLoginIpAttempts,
  authSessions,
  authUsers,
  authVerifications,
} from "@/db/schema";
import { getBetterAuthSecondaryStorage, getTrustedClientIp } from "@/lib/rate-limit";
import { derivePurposeKey } from "@/lib/secret-keys";

const database = getDatabase();
const secret = process.env.BETTER_AUTH_SECRET;
const origin = resolveAuthOrigin(process.env);
const resendApiKey = process.env.RESEND_API_KEY;
const sendOTPEmail = createOTPEmailSender({ apiKey: resendApiKey });
const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
const googleSignInEnabled = Boolean(googleClientId && googleClientSecret);
let requestPasswordResetEmail: (email: string) => Promise<void> = async () => {};

function hashLoginEmail(email: string): string {
  return createHmac("sha256", derivePurposeKey("failed-login-email-v1")).update(email.trim().toLowerCase()).digest("hex");
}
function hashLoginIp(ip: string): string {
  return createHmac("sha256", derivePurposeKey("failed-login-ip-v1")).update(ip).digest("hex");
}
function requestIp(request: Request | undefined): string {
  return request ? getTrustedClientIp(request) : "unknown";
}
async function clearFailedLoginAttempts(email: string, ip: string): Promise<void> {
  if (!database || !email.trim()) return;
  await database.delete(authFailedLoginIpAttempts).where(and(
    eq(authFailedLoginIpAttempts.emailHash, hashLoginEmail(email)),
    eq(authFailedLoginIpAttempts.ipHash, hashLoginIp(ip)),
  ));
}
async function recordFailedLoginAttempt(email: string, ip: string): Promise<void> {
  if (!database || !secret || !email.trim() || email.length > 320) return;
  const normalizedEmail = email.trim().toLowerCase();
  const emailHash = hashLoginEmail(normalizedEmail);
  const ipHash = hashLoginIp(ip);
  const now = new Date();
  const nowIso = now.toISOString();
  const windowExpiry = new Date(now.getTime() + 15 * 60 * 1000);
  const windowExpiryIso = windowExpiry.toISOString();
  const [record] = await database.insert(authFailedLoginIpAttempts).values({
    emailHash, ipHash, attempts: 1, windowExpiresAt: windowExpiry, resetEmailSentAt: null,
  }).onConflictDoUpdate({
    target: [authFailedLoginIpAttempts.emailHash, authFailedLoginIpAttempts.ipHash],
    set: {
      attempts: sql`CASE WHEN ${authFailedLoginIpAttempts.windowExpiresAt} <= ${nowIso} THEN 1 ELSE ${authFailedLoginIpAttempts.attempts} + 1 END`,
      windowExpiresAt: sql`CASE WHEN ${authFailedLoginIpAttempts.windowExpiresAt} <= ${nowIso} THEN ${windowExpiryIso} ELSE ${authFailedLoginIpAttempts.windowExpiresAt} END`,
      resetEmailSentAt: sql`CASE WHEN ${authFailedLoginIpAttempts.windowExpiresAt} <= ${nowIso} THEN NULL ELSE ${authFailedLoginIpAttempts.resetEmailSentAt} END`,
      updatedAt: now,
    },
  }).returning({ attempts: authFailedLoginIpAttempts.attempts });
  if (!record || record.attempts < 5) return;

  // Claim the one reset-email send for this 15-minute failure window atomically.
  const [claimed] = await database.update(authFailedLoginIpAttempts).set({
    resetEmailSentAt: now, updatedAt: now,
  }).where(and(
    eq(authFailedLoginIpAttempts.emailHash, emailHash),
    eq(authFailedLoginIpAttempts.ipHash, ipHash),
    gte(authFailedLoginIpAttempts.attempts, 5),
    isNull(authFailedLoginIpAttempts.resetEmailSentAt),
    sql`${authFailedLoginIpAttempts.windowExpiresAt} > ${nowIso}`,
  )).returning({ emailHash: authFailedLoginIpAttempts.emailHash });
  if (!claimed) return;

  const [user] = await database.select({ email: authUsers.email }).from(authUsers)
    .where(eq(authUsers.email, normalizedEmail)).limit(1);
  if (user) await requestPasswordResetEmail(user.email);
}

export const auth = database && secret && origin.baseURL
  ? betterAuth({
      database: drizzleAdapter(database, {
        provider: "pg",
        schema: {
          user: authUsers,
          session: authSessions,
          account: authAccounts,
          verification: authVerifications,
        },
      }),
      secret,
      user: {
        additionalFields: {
          nationality: { type: "string", required: true, input: true },
          preferredCurrency: { type: "string", required: true, input: true },
        },
      },
      baseURL: origin.baseURL,
      trustedOrigins: origin.trustedOrigins,
      advanced: {
        useSecureCookies: process.env.NODE_ENV === "production",
        defaultCookieAttributes: {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
        },
      },
      emailAndPassword: {
        enabled: true,
        requireEmailVerification: true,
        resetPasswordTokenExpiresIn: 3600,
        sendResetPassword: async ({ user, url }) => {
          if (!resendApiKey?.trim()) throw new Error("RESEND_API_KEY is not configured.");
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              from: process.env.RESEND_FROM_EMAIL?.trim() || "AdmitOS <noreply@admitos.in>",
              to: [user.email],
              subject: "Reset your AdmitOS password",
              text: `We received a request to reset your AdmitOS password. Use this secure link within 1 hour:\n\n${url}\n\nIf you did not request this, you can ignore this email.`,
            }),
          });
          if (!response.ok) throw new Error(`Password reset email delivery failed with status ${response.status}`);
        },
      },
      secondaryStorage: getBetterAuthSecondaryStorage(),
      rateLimit: {
        enabled: true,
        window: 60,
        max: 10,
        storage: "secondary-storage",
        customRules: {
          "/sign-up/email": { window: 600, max: 5 },
          "/sign-in/email": { window: 600, max: 30 },
          "/sign-in/email-password": { window: 600, max: 30 },
          "/request-password-reset": { window: 600, max: 5 },
          "/forget-password": { window: 600, max: 5 },
          "/email-otp/send-verification-otp": { window: 60, max: 3 },
          "/email-otp/check-verification-otp": { window: 60, max: 5 },
          "/email-otp/verify-email": { window: 60, max: 5 },
          "/sign-in/email-otp": { window: 60, max: 3 },
          "/email-otp/request-password-reset": { window: 60, max: 3 },
          "/email-otp/reset-password": { window: 60, max: 5 },
          "/forget-password/email-otp": { window: 60, max: 3 },
        },
      },
      hooks: {
        before: createAuthMiddleware(async (ctx) => {
          if (ctx.path !== "/sign-in/email") return;
          const email = typeof ctx.body?.email === "string" ? ctx.body.email.trim().toLowerCase() : "";
          if (!email || !database || !secret) return;
          const [attempts] = await database.select({
            attempts: authFailedLoginIpAttempts.attempts,
            windowExpiresAt: authFailedLoginIpAttempts.windowExpiresAt,
          }).from(authFailedLoginIpAttempts)
            .where(and(eq(authFailedLoginIpAttempts.emailHash, hashLoginEmail(email)), eq(authFailedLoginIpAttempts.ipHash, hashLoginIp(requestIp((ctx as unknown as { request?: Request }).request)))))
            .limit(1);
          if (attempts && attempts.attempts >= 5 && attempts.windowExpiresAt > new Date()) {
            return ctx.json({
              error: { code: "TOO_MANY_FAILED_LOGINS", message: "Too many incorrect password attempts. Use the password-reset link sent to your email." },
            }, { status: 429 });
          }
        }),
        after: createAuthMiddleware(async (ctx) => {
          if (ctx.path !== "/sign-in/email") return;
          const newSession = ctx.context.newSession;
          if (newSession?.user?.email) {
            try { await clearFailedLoginAttempts(newSession.user.email, requestIp((ctx as unknown as { request?: Request }).request)); }
            catch (error) { console.error("Could not clear failed login counters", error); }
            return;
          }
          const returned = ctx.context.returned as { status?: number; statusCode?: number; code?: string; body?: { code?: string } } | undefined;
          const failedPassword = Boolean(returned && (
            returned.status === 401 || returned.statusCode === 401 ||
            returned.code === "INVALID_EMAIL_OR_PASSWORD" || returned.body?.code === "INVALID_EMAIL_OR_PASSWORD"
          ));
          if (failedPassword && typeof ctx.body?.email === "string") {
            try { await recordFailedLoginAttempt(ctx.body.email, requestIp((ctx as unknown as { request?: Request }).request)); }
            catch (error) { console.error("Could not record failed password attempt", error); }
          }
        }),
      },
      emailVerification: {
        sendOnSignUp: true,
        autoSignInAfterVerification: true,
      },
      ...(googleSignInEnabled
        ? {
            socialProviders: {
              google: {
                clientId: googleClientId!,
                clientSecret: googleClientSecret!,
                requireEmailVerification: true,
                prompt: "select_account" as const,
              },
            },
          }
        : {}),
      plugins: [
        emailOTP({
          sendVerificationOTP: sendOTPEmail,
          otpLength: 6,
          expiresIn: 300,
          overrideDefaultEmailVerification: true,
          rateLimit: { window: 60, max: 3 },
        }),
      ],
    })
  : null;

if (auth) {
  requestPasswordResetEmail = async (email: string) => {
    await auth.api.requestPasswordReset({
      body: { email, redirectTo: `${origin.baseURL}/reset-password` },
    });
  };
}

export type AuthenticatedIdentity = {
  id: string;
  email: string;
  name: string;
};

export async function getAuthenticatedIdentity(headers: Headers): Promise<
  | { status: "unavailable" }
  | { status: "unauthenticated" }
  | { status: "authenticated"; user: AuthenticatedIdentity }
> {
  if (!auth) return { status: "unavailable" };
  let session;
  try {
    session = await auth.api.getSession({ headers });
  } catch {
    return { status: "unavailable" };
  }
  if (!session) return { status: "unauthenticated" };
  return {
    status: "authenticated",
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    },
  };
}
