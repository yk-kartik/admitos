import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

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
  await db.execute(sql`CREATE INDEX IF NOT EXISTS support_tickets_user_created_idx ON support_tickets(user_id, created_at DESC)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS support_tickets_status_created_idx ON support_tickets(status, created_at DESC)`);
}

export async function GET(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: { message: "Sign in to view your support tickets." } }, { status: identity.status === "unavailable" ? 503 : 401 });
  const db = getDatabase();
  if (!db) return Response.json({ error: { message: "Support is temporarily unavailable." } }, { status: 503 });
  try {
    await ensureTable(db);
    const rows = await db.execute(sql`
      SELECT id, category, subject, description, status, admin_response, created_at, updated_at
      FROM support_tickets WHERE user_id = ${identity.user.id}
      ORDER BY created_at DESC LIMIT 100
    `);
    return Response.json({ data: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Support tickets could not be loaded", error);
    return Response.json({ error: { message: "Could not load your tickets." } }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: { message: "Sign in to raise a support ticket." } }, { status: identity.status === "unavailable" ? 503 : 401 });
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  const db = getDatabase();
  if (!db) return Response.json({ error: { message: "Support is temporarily unavailable." } }, { status: 503 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const category = typeof body?.category === "string" ? body.category : "";
  const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const allowed = ["account", "applications", "universities", "payments", "technical", "other"];
  if (!allowed.includes(category) || subject.length < 5 || subject.length > 140 || description.length < 20 || description.length > 5000) {
    return Response.json({ error: { message: "Choose a category, enter a 5–140 character subject and describe the issue in 20–5,000 characters." } }, { status: 400 });
  }
  try {
    await ensureTable(db);
    const id = "ADT-" + randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    await db.execute(sql`
      INSERT INTO support_tickets (id, user_id, user_email, category, subject, description)
      VALUES (${id}, ${identity.user.id}, ${identity.user.email}, ${category}, ${subject}, ${description})
    `);
    return Response.json({ data: { id, status: "new" } }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Support ticket creation failed", error);
    return Response.json({ error: { message: "Your ticket could not be created. Please try again or email support@admitos.in." } }, { status: 503 });
  }
}
