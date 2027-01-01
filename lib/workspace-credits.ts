import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";

type ChargeResult = { charged: boolean; alreadyCharged: boolean; available: number };

export async function chargeWorkspaceTokens(
  userId: string,
  amount: number,
  sourceRef: string,
  description: string,
): Promise<ChargeResult> {
  if (!Number.isSafeInteger(amount) || amount <= 0 || !sourceRef.trim()) {
    throw new Error("Invalid Workspace token charge.");
  }
  const db = getDatabase();
  if (!db) throw new Error("Workspace credits are unavailable.");
  const rows = await db.execute(sql`
    WITH user_lock AS MATERIALIZED (
      SELECT id FROM auth_user WHERE id = ${userId} FOR UPDATE
    ),
    balance AS MATERIALIZED (
      SELECT COALESCE(SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE -amount END), 0)::int AS available
      FROM workspace_token_ledger
      WHERE user_id = ${userId}
      AND EXISTS (SELECT 1 FROM user_lock)
    ),
    inserted AS (
      INSERT INTO workspace_token_ledger
        (id, user_id, entry_type, amount, source, source_ref, description, created_at)
      SELECT ${randomUUID()}, ${userId}, 'DEBIT', ${amount}, 'WORKSPACE_USAGE', ${sourceRef}, ${description}, now()
      FROM balance WHERE available >= ${amount}
      ON CONFLICT (source, source_ref) DO NOTHING
      RETURNING id
    )
    SELECT
      EXISTS (SELECT 1 FROM workspace_token_ledger WHERE source = 'WORKSPACE_USAGE' AND source_ref = ${sourceRef}) AS "alreadyCharged",
      (SELECT count(*)::int FROM inserted) AS "insertedCount",
      (SELECT available FROM balance) AS available
  `) as unknown as Array<{ alreadyCharged: boolean; insertedCount: number; available: number }>;
  const row = rows[0];
  const alreadyCharged = Boolean(row?.alreadyCharged);
  return {
    charged: alreadyCharged || Number(row?.insertedCount ?? 0) === 1,
    alreadyCharged,
    available: Number(row?.available ?? 0),
  };
}

export async function chargeWorkspaceMessageReads(userId: string, messageIds: string[]) {
  const uniqueIds = [...new Set(messageIds.filter(Boolean))];
  if (!uniqueIds.length) return { charged: true, required: 0, available: 0 };
  const db = getDatabase();
  if (!db) throw new Error("Workspace credits are unavailable.");
  const rows = await db.execute(sql`
    WITH requested AS MATERIALIZED (
      SELECT DISTINCT unnest(${uniqueIds}::text[]) AS message_id
    ),
    user_lock AS MATERIALIZED (
      SELECT id FROM auth_user WHERE id = ${userId} FOR UPDATE
    ),
    missing AS MATERIALIZED (
      SELECT r.message_id
      FROM requested r
      WHERE NOT EXISTS (
        SELECT 1 FROM workspace_token_ledger l
        WHERE l.source = 'WORKSPACE_USAGE'
          AND l.source_ref = 'mail-read:' || r.message_id
          AND l.user_id = ${userId}
      )
    ),
    balance AS MATERIALIZED (
      SELECT COALESCE(SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE -amount END), 0)::int AS available
      FROM workspace_token_ledger
      WHERE user_id = ${userId}
        AND EXISTS (SELECT 1 FROM user_lock)
    ),
    inserted AS (
      INSERT INTO workspace_token_ledger
        (id, user_id, entry_type, amount, source, source_ref, description, created_at)
      SELECT gen_random_uuid()::text, ${userId}, 'DEBIT', 1, 'WORKSPACE_USAGE',
        'mail-read:' || missing.message_id, 'Read an email in AdmitOS Workforce', now()
      FROM missing CROSS JOIN balance
      WHERE balance.available >= (SELECT count(*) FROM missing)
      ON CONFLICT (source, source_ref) DO NOTHING
      RETURNING id
    )
    SELECT
      (SELECT count(*)::int FROM missing) AS required,
      (SELECT count(*)::int FROM inserted) AS inserted,
      (SELECT available FROM balance) AS available
  `) as unknown as Array<{ required: number; inserted: number; available: number }>;
  const row = rows[0];
  const required = Number(row?.required ?? 0);
  const inserted = Number(row?.inserted ?? 0);
  return {
    charged: required === 0 || inserted === required,
    required,
    available: Number(row?.available ?? 0),
  };
}

export async function refundWorkspaceTokens(userId: string, amount: number, sourceRef: string, description: string) {
  const db = getDatabase();
  if (!db) throw new Error("Workspace credits are unavailable.");
  await db.execute(sql`
    INSERT INTO workspace_token_ledger
      (id, user_id, entry_type, amount, source, source_ref, description, created_at)
    VALUES (${randomUUID()}, ${userId}, 'CREDIT', ${amount}, 'WORKSPACE_USAGE', ${sourceRef}, ${description}, now())
    ON CONFLICT (source, source_ref) DO NOTHING
  `);
}
