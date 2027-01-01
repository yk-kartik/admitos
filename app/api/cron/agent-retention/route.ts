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
