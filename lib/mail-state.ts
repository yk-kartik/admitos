import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE = "admitos_mail_oauth_state";
function secret() {
  const value = process.env.BETTER_AUTH_SECRET;
  if (!value) throw new Error("BETTER_AUTH_SECRET is not configured.");
  return value;
}
function sign(value: string) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}
export function createMailState(userId: string) {
  const payload = Buffer.from(JSON.stringify({ userId, nonce: crypto.randomUUID(), issuedAt: Date.now() })).toString("base64url");
  return { value: `${payload}.${sign(payload)}`, cookieName: COOKIE };
}
export function verifyMailState(value: string | undefined, cookieHeader: string | null) {
  if (!value || !cookieHeader) return null;
  const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!cookie) return null;
  const [payload, signature] = value.split(".");
  const [cookiePayload, cookieSignature] = cookie.split(".");
  if (!payload || !signature || payload !== cookiePayload || !cookieSignature) return null;
  const expected = Buffer.from(sign(payload));
  const actualValueSignature = Buffer.from(signature);
  const actualCookieSignature = Buffer.from(cookieSignature);
  if (
    expected.length !== actualValueSignature.length ||
    expected.length !== actualCookieSignature.length ||
    !timingSafeEqual(expected, actualValueSignature) ||
    !timingSafeEqual(expected, actualCookieSignature)
  ) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { userId: string; issuedAt: number };
    if (!data.userId || Date.now() - data.issuedAt > 10 * 60 * 1000) return null;
    return data.userId;
  } catch { return null; }
}
function secureCookieAttribute() {
  return process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ? " Secure;" : "";
}
export function mailStateCookie(value: string) {
  return `${COOKIE}=${value}; HttpOnly;${secureCookieAttribute()} SameSite=Lax; Path=/api/mail/google; Max-Age=600`;
}
export function clearMailStateCookie() {
  return `${COOKIE}=; HttpOnly;${secureCookieAttribute()} SameSite=Lax; Path=/api/mail/google; Max-Age=0`;
}
