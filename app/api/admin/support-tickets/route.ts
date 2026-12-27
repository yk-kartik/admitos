import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { getDatabase } from "@/db/client";
import { getAdminGate } from "@/lib/admin-2fa";

async function access() {
  const gate = await getAdminGate(await headers());
  if (gate.status !== "authenticated") return { response: Response.json({ error: { message: "Admin sign-in required." } }, { status: gate.status === "unavailable" ? 503 : gate.status === "unauthenticated" ? 401 : 403 }) };
  if (gate.role !== "admin" || !gate.verified) return { response: Response.json({ error: { message: "Verified administrator access required." } }, { status: 403 }) };
  return { ok: true };
}
async function ensureTable(db: NonNullable<ReturnType<typeof getDatabase>>) {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS support_tickets (
      id text PRIMARY KEY,
      user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
      user_email text NOT NULL,
      category text NOT NULL CHECK (category IN ('account','applications','universities','payments','technical','other')),
      subject text NOT NULL,
      description text NOT NULL,
      status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','waiting_on_user','resolved')),
      admin_response text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS support_tickets_status_created_idx ON support_tickets(status, created_at DESC)`);
}
export async function GET() {
  const gate = await access();
  if ("response" in gate) return gate.response;
  const db = getDatabase();
  if (!db) return Response.json({ error: { message: "Database unavailable." } }, { status: 503 });
  try {
    await ensureTable(db);
    const rows = await db.execute(sql`SELECT id, user_id, user_email, category, subject, description, status, admin_response, created_at, updated_at FROM support_tickets ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'waiting_on_user' THEN 2 ELSE 3 END, created_at DESC LIMIT 1000`);
    return Response.json({ data: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Admin support inbox load failed", error);
    return Response.json({ error: { message: "Could not load support tickets." } }, { status: 503 });
  }
}
export async function PATCH(request: Request) {
  const gate = await access();
  if ("response" in gate) return gate.response;
  const db = getDatabase();
  if (!db) return Response.json({ error: { message: "Database unavailable." } }, { status: 503 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  const status = typeof body?.status === "string" ? body.status : "";
  const response = typeof body?.adminResponse === "string" ? body.adminResponse.trim() : "";
  if (!id || !["new","in_progress","waiting_on_user","resolved"].includes(status) || response.length > 5000) return Response.json({ error: { message: "Invalid ticket update." } }, { status: 400 });
  try {
    await ensureTable(db);
    const result = await db.execute(sql`UPDATE support_tickets SET status=${status}, admin_response=${response || null}, updated_at=now() WHERE id=${id} RETURNING id`);
    if (!(result as unknown as Array<{ id: string }>).length) return Response.json({ error: { message: "Ticket not found." } }, { status: 404 });
    return Response.json({ data: { id, status } });
  } catch (error) {
    console.error("Admin support ticket update failed", error);
    return Response.json({ error: { message: "Could not update this ticket." } }, { status: 503 });
  }
}
