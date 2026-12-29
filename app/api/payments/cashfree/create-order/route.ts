import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { cashfreeRequest, getCashfreeConfig, getCashfreeOrderExpiryTime } from "@/lib/cashfree";

type CreateOrderResponse = { order_id: string; cf_order_id?: string | number; payment_session_id: string };

export async function POST(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: { code: "UNAUTHENTICATED", message: "Sign in to add money." } }, { status: identity.status === "unavailable" ? 503 : 401 });
  const limit = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  const config = getCashfreeConfig();
  if (!config.enabled || !config.ready) return Response.json({ error: { code: "CASHFREE_NOT_CONFIGURED", message: "Cashfree wallet top-ups are not enabled yet." } }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const database = getDatabase();
  if (!database) return Response.json({ error: { code: "DATABASE_UNAVAILABLE", message: "Wallet services are unavailable." } }, { status: 503 });

  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: { code: "INVALID_JSON", message: "Invalid request body." } }, { status: 400 }); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return Response.json({ error: { code: "INVALID_INPUT", message: "Enter a top-up amount and mobile number." } }, { status: 400 });
  const body = input as Record<string, unknown>;
  const amount = typeof body.amount === "number" ? body.amount : Number.NaN;
  const phone = typeof body.phone === "string" ? body.phone.replace(/\D/g, "") : "";
  const amountMinor = Math.round(amount * 100);
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000 || Math.abs(amount * 100 - amountMinor) > 0.0001 || !/^[6-9]\d{9}$/.test(phone)) {
    return Response.json({ error: { code: "INVALID_INPUT", message: "Enter an amount between ₹1 and ₹1,00,000 and a valid 10-digit Indian mobile number." } }, { status: 400 });
  }

  const transactionId = randomUUID();
  const orderId = "admitos_" + randomUUID().replace(/-/g, "");
  const appOrigin = (process.env.ADMITOS_APP_URL?.trim() || process.env.BETTER_AUTH_URL?.trim() || "https://www.admitos.in").replace(/\/+$/, "");
  let originUrl: URL;
  try {
    originUrl = new URL(appOrigin);
    if (originUrl.protocol !== "https:") throw new Error("HTTPS required");
    // Cashfree webhooks must target the canonical host directly; the apex host
    // redirects to www and some webhook delivery/test clients do not follow 308.
    if (originUrl.hostname === "admitos.in") originUrl.hostname = "www.admitos.in";
  }
  catch { return Response.json({ error: { code: "APP_URL_INVALID", message: "The AdmitOS public HTTPS URL is not configured correctly." } }, { status: 503 }); }

  try {
    await database.execute(sql`
      INSERT INTO admitos_money_transactions (id,user_id,kind,status,amount_minor,currency,title,reference,metadata)
      VALUES (${transactionId},${identity.user.id},'TOP_UP','PENDING',${amountMinor},'INR','AdmitOS wallet top-up',${orderId},${JSON.stringify({ provider: "cashfree" })}::jsonb)
    `);
    const created = await cashfreeRequest<CreateOrderResponse>("/orders", {
      method: "POST",
      body: JSON.stringify({
        order_id: orderId, order_amount: amountMinor / 100, order_currency: "INR", order_expiry_time: getCashfreeOrderExpiryTime(),
        customer_details: { customer_id: identity.user.id.slice(0, 50), customer_email: identity.user.email, customer_phone: phone },
        order_note: "AdmitOS wallet top-up",
        order_meta: {
          return_url: originUrl.origin + "/money?cashfree_order_id={order_id}",
          notify_url: "https://www.admitos.in/api/payments/cashfree/webhook",
        },
      }),
    }, randomUUID());
    if (!created.payment_session_id || created.order_id !== orderId) throw new Error("Cashfree returned an incomplete order response.");
    await database.execute(sql`
      UPDATE admitos_money_transactions
      SET cashfree_order_id = ${orderId},
          metadata = metadata || ${JSON.stringify({ cashfreeCfOrderId: created.cf_order_id ? String(created.cf_order_id) : null })}::jsonb,
          updated_at = now()
      WHERE id = ${transactionId} AND user_id = ${identity.user.id}
    `);
    return Response.json({ data: { transactionId, orderId, paymentSessionId: created.payment_session_id, mode: config.mode } }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Cashfree order creation failed", error instanceof Error ? error.message : "unknown");
    await database.execute(sql`UPDATE admitos_money_transactions SET status='FAILED',updated_at=now() WHERE id=${transactionId} AND status='PENDING'`).catch(() => undefined);
    return Response.json({ error: { code: "CASHFREE_ORDER_FAILED", message: "Could not start checkout. No wallet balance has been added." } }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
