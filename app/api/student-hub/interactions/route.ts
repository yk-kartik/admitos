import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { decryptMailSecret, encryptMailSecret } from "@/lib/mail-crypto";

type CommentRow = { id: string; body: string; authorName: string | null; createdAt: string };

async function access(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") {
    return Response.json({ error: { message: identity.status === "unavailable" ? "Sign-in is temporarily unavailable." : "Sign in to use community interactions." } }, { status: identity.status === "unavailable" ? 503 : 401 });
  }
  const database = getDatabase();
  if (!database) return Response.json({ error: { message: "Community storage is unavailable." } }, { status: 503 });
  await database.execute(sql`
    CREATE TABLE IF NOT EXISTS student_hub_items (
      id text PRIMARY KEY,
      user_id text NOT NULL,
      author_name text,
      kind text NOT NULL,
      title text NOT NULL,
      body text,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await database.execute(sql`
    CREATE TABLE IF NOT EXISTS student_hub_comments (
      id text PRIMARY KEY,
      post_id text NOT NULL REFERENCES student_hub_items(id) ON DELETE CASCADE,
      user_id text NOT NULL,
      author_name text,
      body text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await database.execute(sql`ALTER TABLE student_hub_comments ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('pending', 'approved', 'hidden'))`);
  await database.execute(sql`CREATE INDEX IF NOT EXISTS student_hub_comments_post_idx ON student_hub_comments (post_id, created_at ASC)`);
  await database.execute(sql`
    CREATE TABLE IF NOT EXISTS student_hub_reactions (
      post_id text NOT NULL REFERENCES student_hub_items(id) ON DELETE CASCADE,
      user_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (post_id, user_id)
    )
  `);
  return { user: identity.user, database };
}

export async function GET(request: Request): Promise<Response> {
  try {
    const state = await access(request);
    if (!("user" in state)) return state;
    const postId = new URL(request.url).searchParams.get("postId") || "";
    if (!postId) return Response.json({ error: { message: "A post is required." } }, { status: 400 });
    const rows = await state.database.execute(sql`
      SELECT c.id, c.body, c.author_name AS "authorName", c.created_at AS "createdAt"
      FROM student_hub_comments c
      INNER JOIN student_hub_items p ON p.id = c.post_id
      WHERE c.post_id = ${postId} AND p.kind = 'community_post' AND p.moderation_status = 'approved' AND c.moderation_status = 'approved'
      ORDER BY c.created_at ASC LIMIT 100
    `);
    const data = (rows as unknown as CommentRow[]).map((comment) => ({
      ...comment,
      body: comment.body.startsWith("enc:v1:") ? decryptMailSecret(comment.body.slice(7)) : comment.body,
    }));
    return Response.json({ data });
  } catch (error) {
    console.error("Community comments read failed", error);
    return Response.json({ error: { message: "Could not load comments." } }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  const state = await access(request);
  if (!("user" in state)) return state;
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: state.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  try {
    const payload = await request.json() as Record<string, unknown>;
    const postId = typeof payload.postId === "string" ? payload.postId : "";
    const action = payload.action;
    if (!postId || (action !== "comment" && action !== "reaction")) {
      return Response.json({ error: { message: "Choose a valid community action." } }, { status: 400 });
    }
    const post = await state.database.execute(sql`SELECT id FROM student_hub_items WHERE id = ${postId} AND kind = 'community_post' AND moderation_status = 'approved' LIMIT 1`);
    if (!(post as unknown as Array<{ id: string }>).length) return Response.json({ error: { message: "This post is no longer available." } }, { status: 404 });

    if (action === "reaction") {
      const existing = await state.database.execute(sql`SELECT post_id FROM student_hub_reactions WHERE post_id = ${postId} AND user_id = ${state.user.id} LIMIT 1`);
      const reacted = !(existing as unknown as Array<{ post_id: string }>).length;
      if (reacted) {
        await state.database.execute(sql`INSERT INTO student_hub_reactions (post_id, user_id) VALUES (${postId}, ${state.user.id}) ON CONFLICT DO NOTHING`);
      } else {
        await state.database.execute(sql`DELETE FROM student_hub_reactions WHERE post_id = ${postId} AND user_id = ${state.user.id}`);
      }
      const countRows = await state.database.execute(sql`SELECT count(*)::int AS count FROM student_hub_reactions WHERE post_id = ${postId}`);
      const reactionCount = Number((countRows as unknown as Array<{ count: number }>)[0]?.count || 0);
      return Response.json({ data: { reacted, reactionCount } });
    }

    const body = typeof payload.body === "string" ? payload.body.trim() : "";
    if (!body || body.length > 1000) return Response.json({ error: { message: "Comments must be between 1 and 1,000 characters." } }, { status: 400 });
    if (!process.env.MAIL_TOKEN_ENCRYPTION_KEY) {
      return Response.json({ error: { message: "Encrypted community storage is not configured yet." } }, { status: 503 });
    }
    const encryptedBody = "enc:v1:" + encryptMailSecret(body);
    const inserted = await state.database.execute(sql`
      INSERT INTO student_hub_comments (id, post_id, user_id, author_name, body, moderation_status)
      VALUES (${randomUUID()}, ${postId}, ${state.user.id}, ${state.user.name}, ${encryptedBody}, 'pending')
      RETURNING id, body, author_name AS "authorName", created_at AS "createdAt"
    `);
    const created = (inserted as unknown as CommentRow[])[0];
    return Response.json({ data: { ...created, body: created.body.startsWith("enc:v1:") ? decryptMailSecret(created.body.slice(7)) : created.body } }, { status: 201 });
  } catch (error) {
    console.error("Community interaction write failed", error);
    return Response.json({ error: { message: "Could not save this interaction." } }, { status: 500 });
  }
}
