import { getAuthenticatedIdentity } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { sql } from "drizzle-orm";

export async function GET(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") {
    return Response.json({ error: "Authentication required." }, { status: identity.status === "unavailable" ? 503 : 401 });
  }
  const db = getDatabase();
  if (!db) return Response.json({ error: "Workspace credits are unavailable." }, { status: 503 });
  try {
    const rows = await db.execute(sql`
      SELECT
        COALESCE(SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE -amount END), 0)::int AS balance,
        COALESCE(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE 0 END), 0)::int AS spent
      FROM workspace_token_ledger
      WHERE user_id = ${identity.user.id}
    `) as unknown as Array<{ balance: number; spent: number }>;
    const [history, applicationUsage] = await Promise.all([
      db.execute(sql`
        SELECT id, entry_type AS "entryType", amount, description, created_at AS "createdAt"
        FROM workspace_token_ledger
        WHERE user_id = ${identity.user.id}
        ORDER BY created_at DESC
        LIMIT 50
      `) as unknown as Promise<Array<{ id: string; entryType: "CREDIT" | "DEBIT"; amount: number; description: string; createdAt: string }>>,
      db.execute(sql`
        SELECT count(*)::int AS submitted
        FROM applications a INNER JOIN student_profiles p ON p.id=a.student_profile_id
        WHERE p.user_id=${identity.user.id} AND a.status='Submitted'
      `) as unknown as Promise<Array<{ submitted: number }>>,
    ]);
    const submitted = Number(applicationUsage[0]?.submitted ?? 0);
    let purchasedAvailable = 0;
    try {
      const entitlementBalance = await db.execute(sql`
        SELECT COALESCE(SUM(CASE WHEN entry_type='CREDIT' THEN amount ELSE -amount END),0)::int AS balance
        FROM application_entitlement_ledger WHERE user_id=${identity.user.id}
      `) as unknown as Array<{ balance: number }>;
      purchasedAvailable = Number(entitlementBalance[0]?.balance ?? 0);
    } catch {
      // Until migration 0017 is applied, preserve token balance/history and report no purchased application allowances.
    }
    const freeRemaining = Math.max(0, 5 - submitted);
    return Response.json({
      data: {
        balance: Number(rows[0]?.balance ?? 0),
        spent: Number(rows[0]?.spent ?? 0),
        history: history.map((entry) => ({ ...entry, amount: Number(entry.amount) })),
        applications: { submitted, freeAllowance: 5, freeRemaining, purchasedAvailable, totalRemaining: freeRemaining + purchasedAvailable },
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load Workspace credit history." }, { status: 503 });
  }
}
