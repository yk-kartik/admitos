import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAdminGate } from "@/lib/admin-2fa";
import { decryptMailSecret } from "@/lib/mail-crypto";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

async function adminAccess(request: Request) {
  const gate = await getAdminGate(request.headers);
  if (gate.status !== "authenticated") {
    return { response: Response.json({ error: "Staff sign-in required." }, { status: gate.status === "unavailable" ? 503 : gate.status === "unauthenticated" ? 401 : 403 }) } as const;
  }
  if (!gate.verified) return { response: Response.json({ error: "Authenticator verification required." }, { status: 403 }) } as const;
  const database = getDatabase();
  if (!database) return { response: Response.json({ error: "Database unavailable." }, { status: 503 }) } as const;
  await database.execute(sql`CREATE TABLE IF NOT EXISTS student_hub_items (id text PRIMARY KEY, user_id text NOT NULL, author_name text, kind text NOT NULL, title text NOT NULL, body text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`);
  await database.execute(sql`ALTER TABLE student_hub_items ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('pending', 'approved', 'hidden'))`);
  await database.execute(sql`CREATE TABLE IF NOT EXISTS student_hub_comments (id text PRIMARY KEY, post_id text NOT NULL REFERENCES student_hub_items(id) ON DELETE CASCADE, user_id text NOT NULL, author_name text, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
  await database.execute(sql`ALTER TABLE student_hub_comments ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('pending', 'approved', 'hidden'))`);
  return { user: gate.user, database, role: gate.role } as const;
}

export async function GET(request: Request) {
  const access = await adminAccess(request);
  if ("response" in access) return access.response;
  try {
    const [posts, comments] = await Promise.all([
      access.database.execute(sql`
        SELECT id, title, body, author_name AS "authorName", created_at AS "createdAt"
        FROM student_hub_items
        WHERE kind = 'community_post' AND moderation_status = 'pending'
        ORDER BY created_at ASC LIMIT 200
      `),
      access.database.execute(sql`
        SELECT c.id, c.post_id AS "postId", c.body, c.author_name AS "authorName",
          c.created_at AS "createdAt", p.title AS "postTitle"
        FROM student_hub_comments c
        INNER JOIN student_hub_items p ON p.id = c.post_id
        WHERE c.moderation_status = 'pending' AND p.kind = 'community_post'
          AND p.moderation_status = 'approved'
        ORDER BY c.created_at ASC LIMIT 200
      `),
    ]);
    const postData = (posts as unknown as Array<{ id: string; title: string; body: string | null; authorName: string | null; createdAt: string }>).map((row) => ({
      ...row,
      title: row.title.startsWith("enc:v1:") ? decryptMailSecret(row.title.slice(7)) : row.title,
      body: row.body?.startsWith("enc:v1:") ? decryptMailSecret(row.body.slice(7)) : row.body,
    }));
    const commentData = (comments as unknown as Array<{ id: string; postId: string; body: string; authorName: string | null; createdAt: string; postTitle: string }>).map((row) => ({
      ...row,
      body: row.body.startsWith("enc:v1:") ? decryptMailSecret(row.body.slice(7)) : row.body,
    }));
    return Response.json({ posts: postData, comments: commentData });
  } catch (error) {
    console.error("Community moderation queue failed", error);
    return Response.json({ error: "Could not load the moderation queue." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const access = await adminAccess(request);
  if ("response" in access) return access.response;
  if (access.role === "viewer") return Response.json({ error: "Editor or Admin role required for moderation changes." }, { status: 403 });
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: access.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  try {
    const body = await request.json().catch(() => null) as { id?: unknown; type?: unknown; status?: unknown } | null;
    const id = typeof body?.id === "string" ? body.id : "";
    const type = body?.type;
    const status = body?.status;
    if (!id || (type !== "post" && type !== "comment") || (status !== "approved" && status !== "hidden")) {
      return Response.json({ error: "Choose a valid item and moderation action." }, { status: 400 });
    }
    const table = type === "post" ? "student_hub_items" : "student_hub_comments";
    const updated = type === "post"
      ? await access.database.execute(sql`
          UPDATE student_hub_items SET moderation_status = ${status}, updated_at = now()
          WHERE id = ${id} AND kind = 'community_post' AND moderation_status = 'pending' RETURNING id
        `)
      : await access.database.execute(sql`
          UPDATE student_hub_comments SET moderation_status = ${status}
          WHERE id = ${id} AND moderation_status = 'pending' RETURNING id
        `);
    void table;
    if (!(updated as unknown[]).length) return Response.json({ error: "Pending item not found." }, { status: 404 });
    return Response.json({ ok: true, id, type, status });
  } catch (error) {
    console.error("Community moderation update failed", error);
    return Response.json({ error: "Could not update moderation status." }, { status: 503 });
  }
}
