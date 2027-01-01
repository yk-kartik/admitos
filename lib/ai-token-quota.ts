import "server-only";
import { sql } from "drizzle-orm";
import type { AppDatabase } from "@/db/client";

export type AiTokenReservation = {
  userId: string;
  monthStart: string;
  inputTokens: number;
  outputTokens: number;
  monthlyLimit: number;
};

type UsageRow = { inputTokens: number; outputTokens: number; monthStart?: string };

export async function reserveAiTokens(
  database: AppDatabase,
  userId: string,
  inputTokens: number,
  outputTokens: number,
  monthlyLimit: number,
): Promise<{ reservation: AiTokenReservation | null; usedTokens: number }> {
  const reservedInput = Math.max(0, Math.ceil(inputTokens));
  const reservedOutput = Math.max(0, Math.ceil(outputTokens));
  const rows = await database.execute(sql`
    INSERT INTO mail_agent_token_usage
      (user_id, month_start, input_tokens, output_tokens, request_count, estimated_requests, updated_at)
    SELECT
      ${userId}, date_trunc('month', now())::date, ${reservedInput}, ${reservedOutput}, 1, 1, now()
    WHERE ${reservedInput} + ${reservedOutput} <= ${monthlyLimit}
    ON CONFLICT (user_id, month_start) DO UPDATE SET
      input_tokens = mail_agent_token_usage.input_tokens + EXCLUDED.input_tokens,
      output_tokens = mail_agent_token_usage.output_tokens + EXCLUDED.output_tokens,
      request_count = mail_agent_token_usage.request_count + 1,
      estimated_requests = mail_agent_token_usage.estimated_requests + 1,
      updated_at = now()
    WHERE mail_agent_token_usage.input_tokens + mail_agent_token_usage.output_tokens
      + EXCLUDED.input_tokens + EXCLUDED.output_tokens <= ${monthlyLimit}
    RETURNING input_tokens AS "inputTokens", output_tokens AS "outputTokens",
      month_start::text AS "monthStart"
  `) as unknown as UsageRow[];
  const row = rows[0];
  if (!row?.monthStart) {
    const currentRows = await database.execute(sql`
      SELECT COALESCE(input_tokens, 0)::int AS "inputTokens",
        COALESCE(output_tokens, 0)::int AS "outputTokens"
      FROM mail_agent_token_usage
      WHERE user_id = ${userId} AND month_start = date_trunc('month', now())::date
      LIMIT 1
    `) as unknown as UsageRow[];
    const current = currentRows[0];
    return { reservation: null, usedTokens: Number(current?.inputTokens || 0) + Number(current?.outputTokens || 0) };
  }
  return {
    reservation: {
      userId,
      monthStart: row.monthStart,
      inputTokens: reservedInput,
      outputTokens: reservedOutput,
      monthlyLimit,
    },
    usedTokens: Number(row.inputTokens) + Number(row.outputTokens),
  };
}

export async function releaseAiTokenReservation(database: AppDatabase, reservation: AiTokenReservation): Promise<void> {
  await database.execute(sql`
    UPDATE mail_agent_token_usage
    SET input_tokens = GREATEST(0, input_tokens - ${reservation.inputTokens}),
      output_tokens = GREATEST(0, output_tokens - ${reservation.outputTokens}),
      request_count = GREATEST(0, request_count - 1),
      estimated_requests = GREATEST(0, estimated_requests - 1),
      updated_at = now()
    WHERE user_id = ${reservation.userId} AND month_start = ${reservation.monthStart}::date
  `);
}

export async function reconcileAiTokenReservation(
  database: AppDatabase,
  reservation: AiTokenReservation,
  actualInputTokens: number,
  actualOutputTokens: number,
  estimated: boolean,
): Promise<{ inputTokens: number; outputTokens: number; usedTokens: number; estimated: boolean }> {
  const inputTokens = Math.max(0, Math.floor(actualInputTokens));
  const outputTokens = Math.max(0, Math.floor(actualOutputTokens));
  const rows = await database.execute(sql`
    UPDATE mail_agent_token_usage
    SET input_tokens = input_tokens - ${reservation.inputTokens} + ${inputTokens},
      output_tokens = output_tokens - ${reservation.outputTokens} + ${outputTokens},
      estimated_requests = estimated_requests - 1 + ${estimated ? 1 : 0},
      updated_at = now()
    WHERE user_id = ${reservation.userId} AND month_start = ${reservation.monthStart}::date
      AND input_tokens + output_tokens - ${reservation.inputTokens} - ${reservation.outputTokens}
        + ${inputTokens} + ${outputTokens} <= ${reservation.monthlyLimit}
    RETURNING input_tokens AS "inputTokens", output_tokens AS "outputTokens"
  `) as unknown as UsageRow[];
  const row = rows[0];
  if (row) {
    return {
      inputTokens,
      outputTokens,
      usedTokens: Number(row.inputTokens) + Number(row.outputTokens),
      estimated,
    };
  }
  const currentRows = await database.execute(sql`
    SELECT input_tokens AS "inputTokens", output_tokens AS "outputTokens"
    FROM mail_agent_token_usage
    WHERE user_id = ${reservation.userId} AND month_start = ${reservation.monthStart}::date
    LIMIT 1
  `) as unknown as UsageRow[];
  const current = currentRows[0];
  return {
    inputTokens: reservation.inputTokens,
    outputTokens: reservation.outputTokens,
    usedTokens: Number(current?.inputTokens || 0) + Number(current?.outputTokens || 0),
    estimated: true,
  };
}
