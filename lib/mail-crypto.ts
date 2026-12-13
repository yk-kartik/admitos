import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function key(): Buffer {
  const secret = process.env.MAIL_TOKEN_ENCRYPTION_KEY;
  if (!secret) throw new Error("MAIL_TOKEN_ENCRYPTION_KEY is not configured.");
  const decoded = Buffer.from(secret, "base64");
  if (decoded.length === 32) return decoded;
  if (secret.length >= 32) return createHash("sha256").update(secret).digest();
  throw new Error("MAIL_TOKEN_ENCRYPTION_KEY must be a 32-byte base64 key or 32+ character secret.");
}
export function encryptMailSecret(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}
export function decryptMailSecret(value: string): string {
  const [iv, tag, data] = value.split(".");
  if (!iv || !tag || !data) throw new Error("Invalid encrypted mail credential.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
