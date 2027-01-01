import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { cashfreeRequest, getCashfreeConfig, getCashfreeOrderExpiryTime } from "@/lib/cashfree";

type CreateOrderResponse = { order_id: string; payment_session_id: string };

export async function POST(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: { message: "Sign in to support AdmitOS." } }, { status: identity.status === "unavailable" ? 503 : 401 });
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  if (process.env.CASHFREE_SUPPORT_ENABLED !== "true") return Response.json({ error: { message: "Support payments are awaiting Cashfree merchant approval." } }, { status: 503 });
  const config = getCashfreeConfig();
  if (!config.enabled || !config.ready) return Response.json({ error: { message: "Cashfree payments are not configured." } }, { status: 503 });
  const database = getDatabase();
  if (!database) return Response.json({ error: { message: "Wallet services are unavailable." } }, { status: 503 });
  const body = await request.json().catch(() => null) as { amount?: unknown; phone?: unknown } | null;
  const amount = typeof body?.amount === "number" ? body.amount : Number.NaN;
  const phone = typeof body?.phone === "string" ? body.phone.replace(/\D/g, "") : "";
  const amountMinor = Math.round(amount * 100);
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000 || Math.abs(amount * 100 - amountMinor) > 0.0001 || !/^[6-9]\d{9}$/.test(phone)) {
    return Response.json({ error: { message: "Enter an amount between ₹1 and ₹1,00,000 and a valid 10-digit Indian mobile number." } }, { status: 400 });
  }
  const transactionId = randomUUID();
  const orderId = "admitos_" + randomUUID().replace(/-/g, "");
  const appOrigin = (process.env.ADMITOS_APP_URL?.trim() || process.env.BETTER_AUTH_URL?.trim() || "https://www.admitos.in").replace(/\/+$/, "");
  let originUrl: URL;
  try {
    originUrl = new URL(appOrigin);
    if (originUrl.protocol !== "https:") throw new Error("HTTPS required");
    if (originUrl.hostname === "admitos.in") originUrl.hostname = "www.admitos.in";
  } catch {
    return Response.json({ error: { message: "The AdmitOS public HTTPS URL is not configured correctly." } }, { status: 503 });
  }
  try {
    await database.execute(sql`
      INSERT INTO admitos_money_transactions (id,user_id,kind,status,amount_minor,currency,title,reference,metadata)
      VALUES (${transactionId},${identity.user.id},'DONATION','PENDING',${amountMinor},'INR','Support AdmitOS',${orderId},${JSON.stringify({provider:"cashfree",purpose:"voluntary_support"})}::jsonb)
    `);
    const created = await cashfreeRequest<CreateOrderResponse>("/orders", {
      method: "POST",
      body: JSON.stringify({
        order_id: orderId, order_amount: amountMinor / 100, order_currency: "INR", order_expiry_time: getCashfreeOrderExpiryTime(),
        customer_details: { customer_id: identity.user.id.slice(0, 50), customer_email: identity.user.email, customer_phone: phone },
        order_note: "Voluntary support for AdmitOS",
        order_meta: {
          return_url: originUrl.origin + "/money?cashfree_order_id={order_id}",
          notify_url: originUrl.origin + "/api/payments/cashfree/webhook",
        },
      }),
    }, randomUUID());
    if (!created.payment_session_id || created.order_id !== orderId) throw new Error("Cashfree returned an incomplete order response.");
    await database.execute(sql`UPDATE admitos_money_transactions SET cashfree_order_id=${orderId},updated_at=now() WHERE id=${transactionId} AND user_id=${identity.user.id}`);
    return Response.json({ data: { orderId, paymentSessionId: created.payment_session_id, mode: config.mode } }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Cashfree support order failed", error instanceof Error ? error.message : "unknown");
    await database.execute(sql`UPDATE admitos_money_transactions SET status='FAILED',updated_at=now() WHERE id=${transactionId} AND status='PENDING'`).catch(() => undefined);
    return Response.json({ error: { message: "Could not start support checkout. No payment was collected." } }, { status: 502 });
  }
}
