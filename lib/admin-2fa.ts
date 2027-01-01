import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { getAdmitOSRole } from "@/lib/admin";
import { derivePurposeKey } from "@/lib/secret-keys";

const COOKIE = "admitos_admin_2fa";
const COOKIE_TTL_SECONDS = 8 * 60 * 60;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function encryptionKey(): Buffer {
  return derivePurposeKey("admin-totp-encryption-v2");
}
function legacyEncryptionKey(): Buffer {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not configured.");
  return createHash("sha256").update(secret).update(":admitos-admin-totp-v1").digest();
}
function encodeBase32(input: Buffer): string {
  let bits = 0, value = 0, output = "";
  for (const byte of input) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { output += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}
function decodeBase32(input: string): Buffer {
  let bits = 0, value = 0;
  const bytes: number[] = [];
  for (const char of input.toUpperCase().replace(/=|\s/g, "")) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error("Invalid authenticator secret.");
    value = (value << 5) | index; bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(bytes);
}
function encryptSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}
function decryptSecretWithKey(value: string, key: Buffer): string {
  const [iv, tag, data] = value.split(".");
  if (!iv || !tag || !data) throw new Error("Invalid encrypted authenticator secret.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
function decryptSecret(value: string): string {
  try {
    return decryptSecretWithKey(value, encryptionKey());
  } catch (currentKeyError) {
    try {
      return decryptSecretWithKey(value, legacyEncryptionKey());
    } catch {
      throw currentKeyError;
    }
  }
}
export function createTotpSecret(): string { return encodeBase32(randomBytes(20)); }
export function encryptTotpSecret(secret: string): string { return encryptSecret(secret); }
export function makeTotpUri(secret: string, email: string): string {
  return `otpauth://totp/${encodeURIComponent("AdmitOS:" + email)}?secret=${secret}&issuer=AdmitOS&algorithm=SHA1&digits=6&period=30`;
}
export function verifyTotp(secret: string, code: string, now = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const key = decodeBase32(secret);
  const counter = Math.floor(now / 30000);
  for (let offset = -1; offset <= 1; offset++) {
    const message = Buffer.alloc(8);
    message.writeBigUInt64BE(BigInt(counter + offset));
    const digest = createHmac("sha1", key).update(message).digest();
    const index = digest[digest.length - 1] & 15;
    const binary = ((digest[index] & 127) << 24) | ((digest[index + 1] & 255) << 16) | ((digest[index + 2] & 255) << 8) | (digest[index + 3] & 255);
    const expected = String(binary % 1_000_000).padStart(6, "0");
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(code))) return true;
  }
  return false;
}
function cookieSignature(payload: string): string {
  return createHmac("sha256", derivePurposeKey("admin-2fa-cookie-v1")).update(payload).digest("base64url");
}
function cookieValue(headers: Headers): string | null {
  const raw = headers.get("cookie") ?? "";
  const match = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(COOKIE + "="));
  return match ? decodeURIComponent(match.slice(COOKIE.length + 1)) : null;
}
function hasVerifiedCookie(headers: Headers, userId: string, sessionId: string): boolean {
  const value = cookieValue(headers);
  if (!value) return false;
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return false;
  const expected = cookieSignature(payload);
  const a = Buffer.from(signature), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { userId: string; sessionId: string; exp: number };
    return data.userId === userId && data.sessionId === sessionId && data.exp > Math.floor(Date.now() / 1000);
  } catch { return false; }
}
export function makeAdmin2faCookie(userId: string, sessionId: string, secure: boolean): string {
  const payload = Buffer.from(JSON.stringify({ userId, sessionId, exp: Math.floor(Date.now() / 1000) + COOKIE_TTL_SECONDS })).toString("base64url");
  const value = payload + "." + cookieSignature(payload);
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${COOKIE_TTL_SECONDS}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}
export async function getAdminGate(headers: Headers) {
  if (!auth) return { status: "unavailable" as const };
  let session;
  try { session = await auth.api.getSession({ headers }); } catch { return { status: "unavailable" as const }; }
  if (!session) return { status: "unauthenticated" as const };
  const role = getAdmitOSRole(session.user.email);
  if (role === "student") return { status: "forbidden" as const };
  const database = getDatabase();
  if (!database) return { status: "unavailable" as const };
  try {
    const rows = await database.execute(sql`SELECT enabled FROM admin_totp WHERE user_id = ${session.user.id} LIMIT 1`);
    const record = (rows as unknown as Array<{ enabled: boolean }>)[0];
    const configured = record?.enabled === true;
    const verified = configured && hasVerifiedCookie(headers, session.user.id, session.session.id);
    return { status: "authenticated" as const, user: { id: session.user.id, email: session.user.email, sessionId: session.session.id }, role, configured, verified };
  } catch { return { status: "unavailable" as const }; }
}
export async function loadTotpSecret(userId: string): Promise<{ secret: string; failed: number; lockedUntil: Date | null } | null> {
  const database = getDatabase();
  if (!database) return null;
  const rows = await database.execute(sql`SELECT secret_ciphertext, failed_verification_count, locked_until FROM admin_totp WHERE user_id = ${userId} LIMIT 1`);
  const row = (rows as unknown as Array<{ secret_ciphertext: string; failed_verification_count: number; locked_until: Date | null }>)[0];
  if (!row) return null;
  return { secret: decryptSecret(row.secret_ciphertext), failed: row.failed_verification_count, lockedUntil: row.locked_until };
}
