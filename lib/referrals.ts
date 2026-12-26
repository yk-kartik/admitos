import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { calculateProfileCompletion } from "@/utils/profile";
import type { StudentProfile } from "@/types/domain";

export async function ensureReferralCode(userId: string): Promise<string> {
  const db = getDatabase();
  if (!db) throw new Error("Referral database unavailable.");
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
    await db.execute(sql`
      INSERT INTO admitos_referral_codes (user_id, code)
      VALUES (${userId}, ${code})
      ON CONFLICT (user_id) DO NOTHING
    `);
    const rows = await db.execute(sql`SELECT code FROM admitos_referral_codes WHERE user_id=${userId} LIMIT 1`) as unknown as Array<{code:string}>;
    if (rows[0]?.code) return rows[0].code;
  }
  throw new Error("Could not allocate a referral code.");
}

export async function awardReferralCompletion(userId: string, email: string, profile: StudentProfile): Promise<void> {
  if (calculateProfileCompletion(profile) !== 100) return;
  const db = getDatabase();
  if (!db) throw new Error("Referral database unavailable.");
  await db.execute(sql`
    WITH qualified AS (
      UPDATE admitos_referral_invites
      SET invitee_user_id = ${userId}, status = 'QUALIFIED', qualified_at = now()
      WHERE invited_email = lower(${email})
        AND referrer_user_id <> ${userId}
        AND status = 'PENDING'
        AND (invitee_user_id IS NULL OR invitee_user_id = ${userId})
        AND EXISTS (SELECT 1 FROM auth_user u WHERE u.id = ${userId} AND lower(u.email) = lower(${email}) AND u.email_verified = true)
      RETURNING id, referrer_user_id, reward_tokens
    )
    INSERT INTO workspace_token_ledger
      (id, user_id, entry_type, amount, source, source_ref, description, created_at)
    SELECT ${randomUUID()}, referrer_user_id, 'CREDIT', reward_tokens,
      'REFERRAL', id, 'Referral reward: invited friend completed their AdmitOS profile', now()
    FROM qualified
    ON CONFLICT (source, source_ref) DO NOTHING
  `);
}
