import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { confirmCashfreeTopUp, getCashfreeConfig, getVerifiedCashfreePayment, verifyCashfreeWebhookSignature } from "@/lib/cashfree";

type CashfreeWebhook = { type?: string; data?: { order?: { order_id?: string } } };

export async function POST(request: Request) {
  if (!getCashfreeConfig().ready) return Response.json({ error: "Webhook is not configured." }, { status: 503 });
  const rawBody = await request.text();
  if (rawBody.length > 1_000_000) return Response.json({ error: "Payload too large." }, { status: 413 });
  if (!verifyCashfreeWebhookSignature(request.headers.get("x-webhook-signature"), request.headers.get("x-webhook-timestamp"), rawBody)) {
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
      SELECT id,amount_minor::text AS amount_minor,currency,status
      FROM admitos_money_transactions WHERE cashfree_order_id=${{orderId} AND kind='TOP_UP' LIMIT 1
    `) as unknown as Array<{ id: string; amount_minor: string; currency: string; status: string }>;
    const transaction = rows[0];
    if (!transaction || transaction.status === "CONFIRMED" || transaction.currency !== "INR") return Response.json({ received: true }, { status: 200 });
    const payment = await getVerifiedCashfreePayment(orderId, Number(transaction.amount_minor));
    if (payment) await confirmCashfreeTopUp(database, transaction.id, payment);
    return Response.json({ received: true }, { status: 200 });
  } catch (error) {
    console.error("Cashfree webhook processing failed", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
