import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { decryptMailSecret, encryptMailSecret } from "@/lib/mail-crypto";

type HubKind = "life_task" | "life_goal" | "life_expense" | "community_post";
type HubRow = {
  id: string;
  kind: HubKind;
  title: string;
  body: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  authorName: string | null;
};

async function ensureHubTable(database: NonNullable<ReturnType<typeof getDatabase>>) {
  await database.execute(sql`
    CREATE TABLE IF NOT EXISTS student_hub_items (
      id text PRIMARY KEY,
      user_id text NOT NULL,
      author_name text,
      kind text NOT NULL CHECK (kind IN ('life_task', 'life_goal', 'life_expense', 'community_post')),
      title text NOT NULL,
      body text,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await database.execute(sql`CREATE INDEX IF NOT EXISTS student_hub_items_user_kind_idx ON student_hub_items (user_id, kind, created_at DESC)`);
  await database.execute(sql`CREATE INDEX IF NOT EXISTS student_hub_items_community_idx ON student_hub_items (kind, created_at DESC)`);
  await database.execute(sql`ALTER TABLE student_hub_items ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('pending', 'approved', 'hidden'))`);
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

}

function jsonObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

async function authenticated(request: Request): Promise<{ ok: true; user: { id: string; email: string; name: string } } | { ok: false; response: Response }> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") {
    return { ok: false, response: Response.json({ error: { message: identity.status === "unavailable" ? "Sign-in is temporarily unavailable." : "Sign in to use your student workspace." } }, { status: identity.status === "unavailable" ? 503 : 401 }) };
  }
  return { ok: true, user: identity.user };
}

export async function GET(request: Request): Promise<Response> {
  const access = await authenticated(request);
  if (!access.ok) return access.response;
  try {
    const database = getDatabase();
    if (!database) return Response.json({ error: { message: "Student workspace storage is unavailable." } }, { status: 503 });
    await ensureHubTable(database);
    const kind = new URL(request.url).searchParams.get("kind");
    const rows = kind === "community"
      ? await database.execute(sql`
          SELECT p.id, p.kind, p.title, p.body, p.metadata, p.created_at AS "createdAt", p.author_name AS "authorName",
            (SELECT count(*)::int FROM student_hub_reactions r WHERE r.post_id = p.id) AS "reactionCount",
            (SELECT count(*)::int FROM student_hub_comments c WHERE c.post_id = p.id AND c.moderation_status = 'approved') AS "commentCount",
            EXISTS(SELECT 1 FROM student_hub_reactions r WHERE r.post_id = p.id AND r.user_id = ${access.user.id}) AS "reactedByMe"
          FROM student_hub_items p WHERE p.kind = 'community_post' AND p.moderation_status = 'approved'
          ORDER BY p.created_at DESC LIMIT 100
        `)
      : await database.execute(sql`
          SELECT id, kind, title, body, metadata, created_at AS "createdAt", author_name AS "authorName"
          FROM student_hub_items WHERE user_id = ${access.user.id}
            AND kind IN ('life_task', 'life_goal', 'life_expense')
          ORDER BY created_at DESC LIMIT 300
        `);
    const data = (rows as unknown as HubRow[]).map((row) => {
      if (row.kind !== "community_post") return row;
      const decrypt = (value: string | null) => value?.startsWith("enc:v1:")
        ? decryptMailSecret(value.slice(7))
        : value;
      return { ...row, title: decrypt(row.title) ?? row.title, body: decrypt(row.body) };
    });
    return Response.json({ data });
  } catch (error) {
    console.error("Student workspace read failed", error);
    return Response.json({ error: { message: "Could not load this workspace. Please retry." } }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  const access = await authenticated(request);
  if ("response" in access) return access.response;
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: access.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  try {
    const database = getDatabase();
    if (!database) return Response.json({ error: { message: "Student workspace storage is unavailable." } }, { status: 503 });
    const body = await request.json() as Record<string, unknown>;
    const kind = body.kind as HubKind;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.body === "string" ? body.body.trim() : "";
    const metadata = jsonObject(body.metadata);
    if (!["life_task", "life_goal", "life_expense", "community_post"].includes(kind)) {
      return Response.json({ error: { message: "Choose a valid workspace item type." } }, { status: 400 });
    }
    if (!title || title.length > 120 || description.length > 2500) {
      return Response.json({ error: { message: "Add a title (up to 120 characters) and keep details under 2,500 characters." } }, { status: 400 });
    }
    if (kind === "community_post" && description.length < 10) {
      return Response.json({ error: { message: "Community posts need at least 10 characters." } }, { status: 400 });
    }
    if (kind === "life_expense") {
      const amount = Number(metadata.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
        return Response.json({ error: { message: "Enter a valid expense amount." } }, { status: 400 });
      }
    }
    await ensureHubTable(database);
    const id = randomUUID();
    if (kind === "community_post" && !process.env.MAIL_TOKEN_ENCRYPTION_KEY) {
      return Response.json({ error: { message: "Encrypted community storage is not configured yet." } }, { status: 503 });
    }
    const storedTitle = kind === "community_post" ? "enc:v1:" + encryptMailSecret(title) : title;
    const storedBody = kind === "community_post" && description ? "enc:v1:" + encryptMailSecret(description) : description || null;
    const inserted = await database.execute(sql`
      INSERT INTO student_hub_items (id, user_id, author_name, kind, title, body, metadata, moderation_status)
      VALUES (${id}, ${access.user.id}, ${access.user.name}, ${kind}, ${storedTitle}, ${storedBody}, ${JSON.stringify(metadata)}::jsonb, ${kind === "community_post" ? "pending" : "approved"})
      RETURNING id, kind, title, body, metadata, created_at AS "createdAt", author_name AS "authorName"
    `);
    const created = (inserted as unknown as HubRow[])[0];
    return Response.json({ data: created }, { status: 201 });
  } catch (error) {
    console.error("Student workspace write failed", error);
    return Response.json({ error: { message: "Could not save this item. Please try again." } }, { status: 500 });
  }
}

export async function PATCH(request: Request): Promise<Response> {
  const access = await authenticated(request);
  if ("response" in access) return access.response;
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: access.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  try {
    const database = getDatabase();
    if (!database) return Response.json({ error: { message: "Student workspace storage is unavailable." } }, { status: 503 });
    const body = await request.json() as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id : "";
    const metadata = body.metadata === undefined ? null : JSON.stringify(jsonObject(body.metadata));
    if (!id) return Response.json({ error: { message: "A valid item is required." } }, { status: 400 });
    await ensureHubTable(database);
    const updated = await database.execute(sql`
      UPDATE student_hub_items
      SET metadata = COALESCE(metadata, '{}'::jsonb) || COALESCE(${metadata}::jsonb, '{}'::jsonb),
          updated_at = now()
      WHERE id = ${id} AND user_id = ${access.user.id}
        AND kind IN ('life_task', 'life_goal')
      RETURNING id
    `);
    if (!(updated as unknown as Array<{ id: string }>).length) {
      return Response.json({ error: { message: "This item could not be found." } }, { status: 404 });
    }
    return Response.json({ data: { id } });
  } catch (error) {
    console.error("Student workspace update failed", error);
    return Response.json({ error: { message: "Could not update this item." } }, { status: 500 });
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const access = await authenticated(request);
  if ("response" in access) return access.response;
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: access.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  try {
    const database = getDatabase();
    if (!database) return Response.json({ error: { message: "Student workspace storage is unavailable." } }, { status: 503 });
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!id) return Response.json({ error: { message: "A valid item is required." } }, { status: 400 });
    await ensureHubTable(database);
    const removed = await database.execute(sql`
      DELETE FROM student_hub_items WHERE id = ${id} AND user_id = ${access.user.id}
      RETURNING id
    `);
    if (!(removed as unknown as Array<{ id: string }>).length) {
      return Response.json({ error: { message: "This item could not be found." } }, { status: 404 });
    }
    return Response.json({ data: { id } });
  } catch (error) {
    console.error("Student workspace delete failed", error);
    return Response.json({ error: { message: "Could not delete this item." } }, { status: 500 });
  }
}
