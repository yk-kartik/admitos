import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAdminGate, loadTotpSecret, makeAdmin2faCookie, verifyTotp } from "@/lib/admin-2fa";

export const dynamic = "force-dynamic";
function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid request origin." }, { status: 403 });
  const gate = await getAdminGate(request.headers);
  if (gate.status !== "authenticated") return Response.json({ error: "Admin sign-in required." }, { status: gate.status === "unavailable" ? 503 : 403 });
  const body = await request.json().catch(() => null) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(code)) return Response.json({ error: "Enter the six-digit authenticator code." }, { status: 400 });
  const database = getDatabase();
  if (!database) return Response.json({ error: "Database unavailable." }, { status: 503 });
  const record = await loadTotpSecret(gate.user.id);
  if (!record) return Response.json({ error: "Set up your authenticator first." }, { status: 409 });
  if (record.lockedUntil && record.lockedUntil.getTime() > Date.now()) return Response.json({ error: "Too many incorrect codes. Try again after the temporary lock expires." }, { status: 429 });
  if (!verifyTotp(record.secret, code)) {
    const next = record.failed + 1;
    const lockedUntil = next >= 5 ? new Date(Date.now() + 10 * 60 * 1000) : null;
    await database.execute(sql`UPDATE admin_totp SET failed_verification_count = ${next >= 5 ? 0 : next}, locked_until = ${lockedUntil} WHERE user_id = ${gate.user.id}`);
    return Response.json({ error: next >= 5 ? "Too many incorrect codes. Try again in 10 minutes." : "That code is incorrect. Check Google Authenticator and try again." }, { status: next >= 5 ? 429 : 401 });
  }
  await database.execute(sql`UPDATE admin_totp SET enabled = true, failed_verification_count = 0, locked_until = NULL WHERE user_id = ${gate.user.id}`);
  const secure = new URL(request.url).protocol === "https:" || process.env.NODE_ENV === "production";
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store", "Set-Cookie": makeAdmin2faCookie(gate.user.id, gate.user.sessionId, secure) } });
}
