import "server-only";
import { decryptMailSecret, encryptMailSecret } from "@/lib/mail-crypto";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { withCircuitBreaker } from "@/lib/circuit-breaker";

const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email";

export function gmailOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.NEXT_PUBLIC_APP_URL);
}
export function gmailAuthorizationUrl(state: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!);
  url.searchParams.set("redirect_uri", new URL("/api/mail/google/callback", process.env.NEXT_PUBLIC_APP_URL!).toString());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GMAIL_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return url.toString();
}
export async function exchangeGoogleCode(code: string) {
  const response = await fetchWithTimeout("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: new URL("/api/mail/google/callback", process.env.NEXT_PUBLIC_APP_URL!).toString(),
      grant_type: "authorization_code",
    }), cache: "no-store",
  });
  const data = await response.json() as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };
  if (!response.ok || !data.access_token) throw new Error(data.error ?? "Google OAuth token exchange failed.");
  return {
    accessToken: encryptMailSecret(data.access_token),
    refreshToken: data.refresh_token ? encryptMailSecret(data.refresh_token) : null,
    expiresAt: new Date(Date.now() + (data.expires_in ?? 3600) * 1000),
    scope: data.scope ?? GMAIL_SCOPE,
  };
}
export async function gmailAccessToken(account: { accessTokenCiphertext: string; refreshTokenCiphertext: string | null; tokenExpiresAt: Date | null }, persist: (tokens: { accessToken: string; expiresAt: Date }) => Promise<void>): Promise<string> {
  if (account.tokenExpiresAt && account.tokenExpiresAt.getTime() > Date.now() + 60_000) return decryptMailSecret(account.accessTokenCiphertext);
  if (!account.refreshTokenCiphertext) throw new Error("Google account needs to be reconnected.");
  const response = await fetchWithTimeout("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: decryptMailSecret(account.refreshTokenCiphertext), client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!, grant_type: "refresh_token",
    }), cache: "no-store",
  });
  const data = await response.json() as { access_token?: string; expires_in?: number; error?: string };
  if (!response.ok || !data.access_token) throw new Error(data.error ?? "Google token refresh failed.");
  const expiresAt = new Date(Date.now() + (data.expires_in ?? 3600) * 1000);
  const encrypted = encryptMailSecret(data.access_token);
  await persist({ accessToken: encrypted, expiresAt });
  return data.access_token;
}
export async function gmailApi<T>(accessToken: string, path: string, init?: RequestInit): Promise<T> {
  return withCircuitBreaker("google-gmail-api", async () => {
    const response = await fetchWithTimeout(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
      ...init, headers: { Authorization: `Bearer ${accessToken}`, ...(init?.headers ?? {}) }, cache: "no-store",
    });
    if (!response.ok) throw new Error(`Gmail API request failed (${response.status}).`);
    return response.json() as Promise<T>;
  });
}
