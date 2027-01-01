import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import type { AppDatabase } from "@/db/client";
import { isCashfreeWebhookTimestampFresh } from "@/lib/cashfree-webhook-timestamp";

export type CashfreeMode = "sandbox" | "production";
export type CashfreePayment = {
  cf_payment_id: string | number; order_id: string; payment_status: string;
  payment_amount: number | string; payment_currency?: string; order_currency?: string; payment_time?: string | null;
};

export function getCashfreeConfig() {
  const mode: CashfreeMode = process.env.CASHFREE_ENV === "production" ? "production" : "sandbox";
  const clientId = process.env.CASHFREE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.CASHFREE_CLIENT_SECRET?.trim() ?? "";
  return {
    enabled: process.env.CASHFREE_ENABLED === "true", ready: Boolean(clientId && clientSecret), mode,
    clientId, clientSecret, apiVersion: process.env.CASHFREE_API_VERSION?.trim() || "2026-01-01",
    baseUrl: mode === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg",
  };
}

export function getCashfreeOrderExpiryTime(): string {
  // Keep newly-created checkout orders usable for a full day instead of the short provider default.
  return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
}

export async function cashfreeRequest<T>(path: string, init: RequestInit = {}, idempotencyKey?: string): Promise<T> {
  const config = getCashfreeConfig();
  if (!config.ready) throw new Error("Cashfree credentials are not configured.");
  const headers = new Headers(init.headers);
  headers.set("x-client-id", config.clientId); headers.set("x-client-secret", config.clientSecret);
  headers.set("x-api-version", config.apiVersion); headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");
  if (idempotencyKey) headers.set("x-idempotency-key", idempotencyKey);
  const response = await fetch(config.baseUrl + path, { ...init, headers, cache: "no-store", signal: init.signal ?? AbortSignal.timeout(15000) });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error("Cashfree API request failed with status " + response.status);
  return payload as T;
}

export function verifyCashfreeWebhookSignature(signature: string | null, timestamp: string | null, rawBody: string): boolean {
  const config = getCashfreeConfig();
  if (!config.ready || !signature || !timestamp || !isCashfreeWebhookTimestampFresh(timestamp)) return false;
  try {
    const expected = createHmac("sha256", config.clientSecret).update(timestamp + rawBody, "utf8").digest("base64");
    const received = Buffer.from(signature, "utf8"); const expectedBuffer = Buffer.from(expected, "utf8");
    return received.length === expectedBuffer.length && timingSafeEqual(received, expectedBuffer);
  } catch { return false; }
}

export async function getVerifiedCashfreePayment(orderId: string, expectedAmountMinor: number): Promise<CashfreePayment | null> {
  const encoded = encodeURIComponent(orderId);
  const [order, payments] = await Promise.all([
    cashfreeRequest<{ order_status: string; order_amount: number | string; order_currency: string }>("/orders/" + encoded),
    cashfreeRequest<CashfreePayment[]>("/orders/" + encoded + "/payments"),
  ]);
  if (order.order_status !== "PAID" || order.order_currency !== "INR" ||
      Math.round(Number(order.order_amount) * 100) !== expectedAmountMinor || !Array.isArray(payments)) return null;
  return payments.find((payment) =>
    payment.order_id === orderId && payment.payment_status === "SUCCESS" &&
    (payment.payment_currency ?? payment.order_currency) === "INR" &&
    Math.round(Number(payment.payment_amount) * 100) === expectedAmountMinor
  ) ?? null;
}

export async function confirmCashfreeTopUp(database: AppDatabase, transactionId: string, payment: CashfreePayment): Promise<void> {
  const paymentTime = payment.payment_time && Number.isFinite(Date.parse(payment.payment_time))
    ? new Date(payment.payment_time).toISOString() : null;
  await database.execute(sql`
    WITH transitioned AS (
      UPDATE admitos_money_transactions
      SET status = 'CONFIRMED', cashfree_payment_id = ${String(payment.cf_payment_id)},
          cashfree_payment_status = 'SUCCESS', cashfree_payment_time = ${paymentTime}, updated_at = now()
      WHERE id = ${transactionId} AND kind = 'TOP_UP' AND status <> 'CONFIRMED'
      RETURNING id, user_id, amount_minor, currency
    )
    INSERT INTO admitos_money_ledger (id, user_id, transaction_id, entry_type, amount_minor, currency, created_at)
    SELECT ${randomUUID()}, user_id, id, 'CREDIT', amount_minor, currency, now()
    FROM transitioned
    ON CONFLICT (transaction_id) DO NOTHING
  `);
}

export async function confirmCashfreePackagePurchase(database: AppDatabase, transactionId: string, payment: CashfreePayment): Promise<void> {
  const paymentTime = payment.payment_time && Number.isFinite(Date.parse(payment.payment_time))
    ? new Date(payment.payment_time).toISOString() : null;
  await database.execute(sql`
    WITH transitioned AS (
      UPDATE admitos_money_transactions
      SET status='CONFIRMED',cashfree_payment_id=${String(payment.cf_payment_id)},
          cashfree_payment_status='SUCCESS',cashfree_payment_time=${paymentTime},updated_at=now()
      WHERE id=${transactionId} AND kind='TOKEN_PURCHASE' AND status<>'CONFIRMED'
      RETURNING id,user_id,metadata
    ),
    token_credit AS (
      INSERT INTO workspace_token_ledger (id,user_id,entry_type,amount,source,source_ref,description,created_at)
      SELECT gen_random_uuid()::text,user_id,'CREDIT',(metadata->>'tokens')::integer,'PACKAGE_PURCHASE',
        'package:'||id,(metadata->>'packageName')||' package purchase',now()
      FROM transitioned
      WHERE COALESCE((metadata->>'tokens')::integer,0)>0
      ON CONFLICT (source,source_ref) DO NOTHING
      RETURNING id
    )
    INSERT INTO application_entitlement_ledger (id,user_id,entry_type,amount,source,source_ref,description,created_at)
    SELECT gen_random_uuid()::text,user_id,'CREDIT',(metadata->>'applications')::integer,'PACKAGE_PURCHASE',
      'package:'||id,(metadata->>'packageName')||' application package purchase',now()
    FROM transitioned
    WHERE COALESCE((metadata->>'applications')::integer,0)>0
    ON CONFLICT (source,source_ref) DO NOTHING
  `);
}
