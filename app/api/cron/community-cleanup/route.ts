import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  const database = getDatabase();
  if (!database) return Response.json({ error: "Database unavailable." }, { status: 503 });
  try {
    await database.execute(sql`CREATE TABLE IF NOT EXISTS student_hub_items (id text PRIMARY KEY, user_id text NOT NULL, author_name text, kind text NOT NULL, title text NOT NULL, body text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`);
    const deleted = await database.execute(sql`
      DELETE FROM student_hub_items
      WHERE kind = 'community_post' AND created_at < now() - interval '24 hours'
      RETURNING id
    `);
    return Response.json({ ok: true, deleted: (deleted as unknown[]).length });
  } catch (error) {
    console.error("Community daily cleanup failed", error);
    return Response.json({ error: "Could not complete community cleanup." }, { status: 503 });
  }
}
