import { getAuthenticatedIdentity } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { sql } from "drizzle-orm";

export async function GET(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "Database unavailable." }, { status: 503 });
  // Rank threads per mailbox in one SQL round-trip, preserving the previous
  // 100-thread-per-account limit without the former N+1 query pattern.
  const rows = await db.execute(sql`
    SELECT id, account_id AS "accountId", provider_thread_id AS "providerThreadId",
      subject, snippet, participants, last_message_at AS "lastMessageAt",
      category, is_read AS "isRead", created_at AS "createdAt", updated_at AS "updatedAt"
    FROM (
      SELECT mt.*,
        row_number() OVER (PARTITION BY mt.account_id ORDER BY mt.last_message_at DESC NULLS LAST) AS rn
      FROM mail_threads mt
      INNER JOIN mail_accounts ma ON ma.id = mt.account_id
      WHERE ma.user_id = ${identity.user.id}
    ) ranked
    WHERE rn <= 100
    ORDER BY "lastMessageAt" DESC NULLS LAST
  `) as unknown as Array<Record<string, unknown>>;
  return Response.json({ threads: rows }, { headers: { "Cache-Control": "no-store" } });
}
