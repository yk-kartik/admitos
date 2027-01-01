import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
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
  const limit = await enforceRateLimit({ policy: "otp", request, userId: gate.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  const body = await request.json().catch(() => null) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(code)) return Response.json({ error: "Enter the six-digit authenticator code." }, { status: 400 });
  const database = getDatabase();
  if (!database) return Response.json({ error: "Database unavailable." }, { status: 503 });
  const record = await loadTotpSecret(gate.user.id);
  if (!record) return Response.json({ error: "Set up your authenticator first." }, { status: 409 });

  const rows = await database.execute(sql`
    UPDATE admin_totp
    SET failed_verification_count = failed_verification_count + 1,
        locked_until = CASE WHEN failed_verification_count + 1 >= 5
          THEN now() + interval '10 minutes' ELSE locked_until END
    WHERE user_id = ${gate.user.id}
      AND failed_verification_count < 5
      AND (locked_until IS NULL OR locked_until <= now())
    RETURNING failed_verification_count, locked_until
  `);
  const reservation = (rows as unknown as Array<{ failed_verification_count: number; locked_until: Date | null }>)[0];
  if (!reservation) return Response.json({ error: "Too many incorrect codes. Try again after the temporary lock expires." }, { status: 429 });
  if (!verifyTotp(record.secret, code)) {
    const locked = reservation.failed_verification_count >= 5;
    return Response.json({ error: locked ? "Too many incorrect codes. Try again in 10 minutes." : "That code is incorrect. Check Google Authenticator and try again." }, { status: locked ? 429 : 401 });
  }
  await database.execute(sql`UPDATE admin_totp SET enabled = true, failed_verification_count = 0, locked_until = NULL WHERE user_id = ${gate.user.id}`);
  const secure = new URL(request.url).protocol === "https:" || process.env.NODE_ENV === "production";
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store", "Set-Cookie": makeAdmin2faCookie(gate.user.id, gate.user.sessionId, secure) } });
}
