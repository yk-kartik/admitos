import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAdminGate, createTotpSecret, encryptTotpSecret, makeTotpUri } from "@/lib/admin-2fa";

export const dynamic = "force-dynamic";
function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}
export async function GET(request: Request) {
  const gate = await getAdminGate(request.headers);
  if (gate.status !== "authenticated") return Response.json({ error: "Admin sign-in required." }, { status: gate.status === "unavailable" ? 503 : 403 });
  return Response.json({ configured: gate.configured, verified: gate.verified }, { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid request origin." }, { status: 403 });
  const gate = await getAdminGate(request.headers);
  if (gate.status !== "authenticated") return Response.json({ error: "Admin sign-in required." }, { status: gate.status === "unavailable" ? 503 : 403 });
  if (gate.configured) return Response.json({ error: "An authenticator is already enabled. Enter its current code." }, { status: 409 });
  const database = getDatabase();
  if (!database) return Response.json({ error: "Database unavailable." }, { status: 503 });
  const secret = createTotpSecret();
  await database.execute(sql`
    INSERT INTO admin_totp (id, user_id, secret_ciphertext, enabled, failed_verification_count, locked_until)
    VALUES (${randomUUID()}, ${gate.user.id}, ${encryptTotpSecret(secret)}, false, 0, NULL)
    ON CONFLICT (user_id) DO UPDATE SET secret_ciphertext = EXCLUDED.secret_ciphertext,
      enabled = false, failed_verification_count = 0, locked_until = NULL
  `);
  return Response.json({ secret, uri: makeTotpUri(secret, gate.user.email) }, { headers: { "Cache-Control": "no-store" } });
}
