import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";

const allowedRetentionDays = [7, 30, 90, 180, 365] as const;

async function getAccess(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") {
    return { response: Response.json({ error: "Sign in to manage AI chat retention." }, { status: identity.status === "unavailable" ? 503 : 401 }) } as const;
  }
  const database = getDatabase();
  if (!database) return { response: Response.json({ error: "Database unavailable." }, { status: 503 }) } as const;
  await database.execute(sql`
    CREATE TABLE IF NOT EXISTS mail_agent_preferences (
      user_id text PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE,
      retention_days integer NOT NULL DEFAULT 90 CHECK (retention_days IN (7, 30, 90, 180, 365)),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  return { user: identity.user, database } as const;
}

export async function GET(request: Request) {
  const access = await getAccess(request);
  if ("response" in access) return access.response;
  try {
    const rows = await access.database.execute(sql`
      SELECT retention_days AS "retentionDays"
      FROM mail_agent_preferences WHERE user_id = ${access.user.id} LIMIT 1
    `);
    const retentionDays = Number((rows as unknown as Array<{ retentionDays: number }>)[0]?.retentionDays ?? 90);
    return Response.json({ retentionDays, options: allowedRetentionDays });
  } catch {
    return Response.json({ error: "Could not load chat retention settings." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const access = await getAccess(request);
  if ("response" in access) return access.response;
  try {
    const body = await request.json().catch(() => null) as { retentionDays?: unknown } | null;
    const retentionDays = Number(body?.retentionDays);
    if (!allowedRetentionDays.includes(retentionDays as typeof allowedRetentionDays[number])) {
      return Response.json({ error: "Choose 7 days, 1 month, 3 months, 6 months, or 1 year." }, { status: 400 });
    }
    await access.database.execute(sql`
      INSERT INTO mail_agent_preferences (user_id, retention_days, updated_at)
      VALUES (${access.user.id}, ${retentionDays}, now())
      ON CONFLICT (user_id) DO UPDATE
      SET retention_days = EXCLUDED.retention_days, updated_at = now()
    `);
    return Response.json({ saved: true, retentionDays });
  } catch {
    return Response.json({ error: "Could not save chat retention settings." }, { status: 503 });
  }
}
