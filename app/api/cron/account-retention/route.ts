import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type InactiveUser = { id: string; email: string; name: string; lastActivity: string };
type NoticeType = "30_day" | "14_day" | "3_day";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "Unauthorized." }, 401);
  const database = getDatabase();
  if (!database) return json({ error: "Database unavailable." }, 503);
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return json({ error: "Account-retention email is not configured." }, 503);
  const deleteDays = Number(process.env.ACCOUNT_INACTIVITY_DELETE_DAYS || 180);
  if (!Number.isInteger(deleteDays) || deleteDays < 180 || deleteDays > 730) return json({ error: "ACCOUNT_INACTIVITY_DELETE_DAYS must be between 180 and 730." }, 503);
  const warnings: Array<{ days: number; type: NoticeType }> = [{ days: deleteDays - 30, type: "30_day" }, { days: deleteDays - 14, type: "14_day" }, { days: deleteDays - 3, type: "3_day" }];
  const origin = (process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "https://admitos.in").replace(/\/$/, "");
  const from = process.env.RESEND_FROM_EMAIL?.trim() || "AdmitOS <noreply@admitos.in>";
  let warningsSent = 0;
  let accountsDeleted = 0;
  try {
    await database.execute(sql`CREATE TABLE IF NOT EXISTS account_retention_notices (id text PRIMARY KEY DEFAULT gen_random_uuid()::text, user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, notice_type text NOT NULL CHECK (notice_type IN ('30_day', '14_day', '3_day')), last_activity_at timestamptz NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(), UNIQUE (user_id, notice_type, last_activity_at))`);
    const rows = await database.execute(sql`
      SELECT u.id, u.email, u.name, GREATEST(u.created_at, u.updated_at,
        COALESCE((SELECT max(s.updated_at) FROM auth_session s WHERE s.user_id = u.id), u.created_at),
        COALESCE((SELECT max(p.updated_at) FROM student_profiles p WHERE p.user_id = u.id), u.created_at),
        COALESCE((SELECT max(c.updated_at) FROM mail_agent_conversations c WHERE c.user_id = u.id), u.created_at)
      ) AS "lastActivity" FROM auth_user u
      WHERE GREATEST(u.created_at, u.updated_at,
        COALESCE((SELECT max(s.updated_at) FROM auth_session s WHERE s.user_id = u.id), u.created_at),
        COALESCE((SELECT max(p.updated_at) FROM student_profiles p WHERE p.user_id = u.id), u.created_at),
        COALESCE((SELECT max(c.updated_at) FROM mail_agent_conversations c WHERE c.user_id = u.id), u.created_at)
      ) < now() - (${deleteDays} * interval '1 day')
      ORDER BY u.created_at ASC LIMIT 500
    `);
    for (const user of rows as unknown as InactiveUser[]) {
      const finalNoticeRows = await database.execute(sql`
        SELECT sent_at AS "sentAt" FROM account_retention_notices
        WHERE user_id = ${user.id} AND notice_type = '3_day' AND last_activity_at = ${user.lastActivity}
        LIMIT 1
      `);
      const finalNotice = (finalNoticeRows as unknown as Array<{ sentAt: string }>)[0];
      if (!finalNotice) {
        const claim = await database.execute(sql`
          INSERT INTO account_retention_notices (user_id, notice_type, last_activity_at)
          VALUES (${user.id}, '3_day', ${user.lastActivity})
          ON CONFLICT (user_id, notice_type, last_activity_at) DO NOTHING RETURNING id
        `);
        if (!(claim as unknown[]).length) continue;
        const finalEmail = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to: [user.email], subject: "Final reminder: keep your AdmitOS account", text: "Hello " + (user.name || "there") + ",\n\nYour AdmitOS account has been inactive for at least " + deleteDays + " days. Your account and its saved data are scheduled for deletion in 3 days. Sign in at " + origin + "/sign-in to keep your account.\n\nThis is your final automated reminder." }),
          cache: "no-store", signal: AbortSignal.timeout(10000),
        });
        if (!finalEmail.ok) {
          await database.execute(sql`DELETE FROM account_retention_notices WHERE user_id = ${user.id} AND notice_type = '3_day' AND last_activity_at = ${user.lastActivity}`);
          console.error("Final account-retention warning failed", { userId: user.id, status: finalEmail.status });
          continue;
        }
        warningsSent += 1;
        continue;
      }
      if (Date.now() - new Date(finalNotice.sentAt).getTime() < 3 * 86400000) continue;
      await database.execute(sql`DELETE FROM auth_user WHERE id = ${user.id}`);
      accountsDeleted += 1;
    }
    const warningRows = await database.execute(sql`
      SELECT u.id, u.email, u.name, GREATEST(u.created_at, u.updated_at,
        COALESCE((SELECT max(s.updated_at) FROM auth_session s WHERE s.user_id = u.id), u.created_at),
        COALESCE((SELECT max(p.updated_at) FROM student_profiles p WHERE p.user_id = u.id), u.created_at),
        COALESCE((SELECT max(c.updated_at) FROM mail_agent_conversations c WHERE c.user_id = u.id), u.created_at)
      ) AS "lastActivity" FROM auth_user u
      WHERE GREATEST(u.created_at, u.updated_at,
        COALESCE((SELECT max(s.updated_at) FROM auth_session s WHERE s.user_id = u.id), u.created_at),
        COALESCE((SELECT max(p.updated_at) FROM student_profiles p WHERE p.user_id = u.id), u.created_at),
        COALESCE((SELECT max(c.updated_at) FROM mail_agent_conversations c WHERE c.user_id = u.id), u.created_at)
      ) < now() - (${deleteDays - 30} * interval '1 day') AND GREATEST(u.created_at, u.updated_at,
        COALESCE((SELECT max(s.updated_at) FROM auth_session s WHERE s.user_id = u.id), u.created_at),
        COALESCE((SELECT max(p.updated_at) FROM student_profiles p WHERE p.user_id = u.id), u.created_at),
        COALESCE((SELECT max(c.updated_at) FROM mail_agent_conversations c WHERE c.user_id = u.id), u.created_at)
      ) >= now() - (${deleteDays} * interval '1 day')
      ORDER BY u.created_at ASC LIMIT 500
    `);
    for (const user of warningRows as unknown as InactiveUser[]) {
      const inactiveDays = Math.floor((Date.now() - new Date(user.lastActivity).getTime()) / 86400000);
      const warning = warnings.filter((item) => inactiveDays >= item.days).pop();
      if (!warning) continue;
      const claim = await database.execute(sql`INSERT INTO account_retention_notices (user_id, notice_type, last_activity_at) VALUES (${user.id}, ${warning.type}, ${user.lastActivity}) ON CONFLICT (user_id, notice_type, last_activity_at) DO NOTHING RETURNING id`);
      if (!(claim as unknown[]).length) continue;
      const subject = warning.type === "3_day" ? "Your AdmitOS account is scheduled for deletion soon" : "Keep your AdmitOS account active";
      const message = "Hello " + (user.name || "there") + ",\n\nYour AdmitOS account has not been used for " + inactiveDays + " days. Accounts inactive for " + deleteDays + " days are scheduled for deletion.\n\nSign in at " + origin + "/sign-in before the deadline to keep your account and saved data. If you no longer need AdmitOS, no action is required.\n\nThis is an automated account-retention notice.";
      const sent = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [user.email], subject, text: message }), cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (!sent.ok) {
        await database.execute(sql`DELETE FROM account_retention_notices WHERE user_id = ${user.id} AND notice_type = ${warning.type} AND last_activity_at = ${user.lastActivity}`);
        console.error("Account-retention warning delivery failed", { userId: user.id, status: sent.status });
        continue;
      }
      warningsSent += 1;
    }
    return json({ ok: true, warningsSent, accountsDeleted, deleteAfterDays: deleteDays });
  } catch (error) {
    console.error("Account-retention job failed", error);
    return json({ error: "Account-retention job failed." }, 503);
  }
}
