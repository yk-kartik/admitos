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
    await database.execute(sql`
      CREATE TABLE IF NOT EXISTS mail_agent_preferences (
        user_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
        retention_days integer NOT NULL DEFAULT 90 CHECK (retention_days IN (7, 30, 90, 180, 365)),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const deleted = await database.execute(sql`
      DELETE FROM mail_agent_conversations AS conversation
      WHERE conversation.updated_at < now() - (
        COALESCE((
          SELECT preference.retention_days
          FROM mail_agent_preferences AS preference
          WHERE preference.user_id = conversation.user_id
        ), 90) * interval '1 day'
      )
      RETURNING conversation.id
    `);
    return Response.json({ ok: true, deleted: (deleted as unknown[]).length });
  } catch (error) {
    console.error("AI chat retention cleanup failed", error);
    return Response.json({ error: "Could not complete chat retention cleanup." }, { status: 503 });
  }
}
