import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";
import { decryptMailSecret } from "@/lib/mail-crypto";

async function adminAccess(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") {
    return { response: Response.json({ error: "Sign in to continue." }, { status: identity.status === "unavailable" ? 503 : 401 }) } as const;
  }
  if (!isAdminEmail(identity.user.email)) {
    return { response: Response.json({ error: "Admin access required." }, { status: 403 }) } as const;
  }
  const database = getDatabase();
  if (!database) return { response: Response.json({ error: "Database unavailable." }, { status: 503 }) } as const;
  await database.execute(sql`CREATE TABLE IF NOT EXISTS student_hub_items (id text PRIMARY KEY, user_id text NOT NULL, author_name text, kind text NOT NULL, title text NOT NULL, body text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`);
  await database.execute(sql`ALTER TABLE student_hub_items ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('pending', 'approved', 'hidden'))`);
  return { database } as const;
}

export async function GET(request: Request) {
  const access = await adminAccess(request);
  if ("response" in access) return access.response;
  try {
    const rows = await access.database.execute(sql`
      SELECT id, title, body, author_name AS "authorName", created_at AS "createdAt"
      FROM student_hub_items
      WHERE kind = 'community_post' AND moderation_status = 'pending'
      ORDER BY created_at ASC LIMIT 200
    `);
    const data = (rows as unknown as Array<{ id: string; title: string; body: string | null; authorName: string | null; createdAt: string }>).map((row) => ({
      ...row,
      title: row.title.startsWith("enc:v1:") ? decryptMailSecret(row.title.slice(7)) : row.title,
      body: row.body?.startsWith("enc:v1:") ? decryptMailSecret(row.body.slice(7)) : row.body,
    }));
    return Response.json({ data });
  } catch {
    return Response.json({ error: "Could not load the moderation queue." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const access = await adminAccess(request);
  if ("response" in access) return access.response;
  try {
    const body = await request.json().catch(() => null) as { id?: unknown; status?: unknown } | null;
    const id = typeof body?.id === "string" ? body.id : "";
    const status = body?.status;
    if (!id || (status !== "approved" && status !== "hidden")) {
      return Response.json({ error: "Choose a valid post and moderation action." }, { status: 400 });
    }
    const updated = await access.database.execute(sql`
      UPDATE student_hub_items SET moderation_status = ${status}, updated_at = now()
      WHERE id = ${id} AND kind = 'community_post' AND moderation_status = 'pending'
      RETURNING id
    `);
    if (!(updated as unknown[]).length) return Response.json({ error: "Pending post not found." }, { status: 404 });
    return Response.json({ ok: true, id, status });
  } catch {
    return Response.json({ error: "Could not update moderation status." }, { status: 503 });
  }
}
