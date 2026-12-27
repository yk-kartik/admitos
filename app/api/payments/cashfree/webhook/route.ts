import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { confirmCashfreePackagePurchase, confirmCashfreeTopUp, getCashfreeConfig, getVerifiedCashfreePayment, verifyCashfreeWebhookSignature } from "@/lib/cashfree";

type CashfreeWebhook = { type?: string; data?: { order?: { order_id?: string } } };

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (rawBody.length > 1_000_000) return Response.json({ error: "Payload too large." }, { status: 413 });

  const signature = request.headers.get("x-webhook-signature");
  const timestamp = request.headers.get("x-webhook-timestamp");

  // Cashfree's dashboard endpoint Test is a connectivity probe, not a payment
  // notification. A request with neither signature header is acknowledged but
  // never parsed, queried, or allowed to change wallet state. If either header
  // is present, require both and verify the signature before processing.
  if (!signature && !timestamp) {
    return Response.json({ received: true, probe: true }, { status: 200 });
  }
  if (!signature || !timestamp || !getCashfreeConfig().ready) {
    return Response.json({ error: "Webhook signature headers or configuration are invalid." }, { status: 401 });
  }
  if (!verifyCashfreeWebhookSignature(signature, timestamp, rawBody)) {
    return Response.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: CashfreeWebhook;
  try { event = JSON.parse(rawBody) as CashfreeWebhook; }
  catch { return Response.json({ error: "Invalid JSON payload." }, { status: 400 }); }
  if (event.type !== "PAYMENT_SUCCESS_WEBHOOK") return Response.json({ received: true }, { status: 200 });
  const orderId = event.data?.order?.order_id ?? "";
  if (!/^admitos_[a-f0-9]{32}$/.test(orderId)) return Response.json({ received: true }, { status: 200 });
  const database = getDatabase();
  if (!database) return Response.json({ error: "Database unavailable." }, { status: 503 });
  try {
    const rows = await database.execute(sql`
      SELECT id,amount_minor::text AS amount_minor,currency,status,kind
      FROM admitos_money_transactions WHERE cashfree_order_id=${orderId} AND kind IN ('TOP_UP','DONATION','TOKEN_PURCHASE') LIMIT 1
    `) as unknown as Array<{ id: string; amount_minor: string; currency: string; status: string; kind: string }>;
    const transaction = rows[0];
    if (!transaction || transaction.status === "CONFIRMED" || transaction.currency !== "INR") return Response.json({ received: true }, { status: 200 });
    const payment = await getVerifiedCashfreePayment(orderId, Number(transaction.amount_minor));
    if (!payment) {
      // Cashfree may deliver the success event before its order/payment API
      // reflects the final state. Return 5xx so Cashfree retries instead of
      // acknowledging an event that has not yet credited the wallet.
      return Response.json({ error: "Payment confirmation is not available yet." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    if (transaction.kind === "TOKEN_PURCHASE") {\n      await confirmCashfreePackagePurchase(database, transaction.id, payment);\n    } else if (transaction.kind === "DONATION") {
      await database.execute(sql`
        UPDATE admitos_money_transactions
        SET status='CONFIRMED',cashfree_payment_id=${String(payment.cf_payment_id)},
            cashfree_payment_status='SUCCESS',
            cashfree_payment_time=${payment.payment_time && Number.isFinite(Date.parse(payment.payment_time)) ? new Date(payment.payment_time).toISOString() : null},
            updated_at=now()
        WHERE id=${transaction.id} AND kind='DONATION' AND status<>'CONFIRMED'
      `);
    } else {
      await confirmCashfreeTopUp(database, transaction.id, payment);
    }
    return Response.json({ received: true }, { status: 200 });
  } catch (error) {
    console.error("Cashfree webhook processing failed", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
