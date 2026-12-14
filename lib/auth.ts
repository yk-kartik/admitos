import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins/email-otp";
import { getDatabase } from "@/db/client";
import { resolveAuthOrigin } from "@/lib/auth-origin";
import { createOTPEmailSender } from "@/lib/auth-email";
import {
  authAccounts,
  authSessions,
  authUsers,
  authVerifications,
} from "@/db/schema";
import { getBetterAuthSecondaryStorage, hasUpstashConfig } from "@/lib/rate-limit";

const database = getDatabase();
const secret = process.env.BETTER_AUTH_SECRET;
const origin = resolveAuthOrigin(process.env);
const resendApiKey = process.env.RESEND_API_KEY;
const sendOTPEmail = createOTPEmailSender({ apiKey: resendApiKey });
const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
const googleSignInEnabled = Boolean(googleClientId && googleClientSecret);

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
      baseURL: origin.baseURL,
      trustedOrigins: origin.trustedOrigins,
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
              text: `We received a request to reset your AdmitOS password. Use this secure link within 1 hour:\\n\\n${url}\\n\\nIf you did not request this, you can ignore this email.`,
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
        storage: hasUpstashConfig() ? "secondary-storage" : "memory",
        customRules: {
          "/sign-up/email": { window: 600, max: 5 },
          "/sign-in/email-password": { window: 600, max: 10 },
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
