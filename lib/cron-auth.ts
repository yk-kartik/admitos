import { createHash, timingSafeEqual } from "node:crypto";

export function verifyCronBearer(request: Request, secret = process.env.CRON_SECRET): boolean | null {
  if (!secret?.trim()) return null;
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const supplied = createHash("sha256").update(request.headers.get("authorization") ?? "").digest();
  return timingSafeEqual(expected, supplied);
}

export function getConfiguredAcademicYear(env = process.env): string {
  const configured = env.ADMITOS_ACADEMIC_YEAR?.trim();
  if (!configured) return "2027/28";
  const match = /^(20\d{2})\/(\d{2})$/.exec(configured);
  if (!match || String(Number(match[1]) + 1).slice(-2) !== match[2]) {
    throw new Error("ADMITOS_ACADEMIC_YEAR must use the format YYYY/YY for consecutive years.");
  }
  return configured;
}
