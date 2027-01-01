import "server-only";
import { hkdfSync } from "node:crypto";

export function derivePurposeKey(purpose: string): Buffer {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not configured.");
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/i.test(purpose)) throw new Error("Invalid key derivation purpose.");
  return Buffer.from(hkdfSync("sha256", secret, "admitos-secret-separation-v1", `admitos:${purpose}`, 32));
}
