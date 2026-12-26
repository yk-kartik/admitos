# Cashfree Payment Gateway setup for AdmitOS

This integration adds Cashfree-hosted checkout for INR wallet top-ups. It does not currently convert INR balance into AdmitOS tokens, accept donations, or collect university tuition.

## Required Vercel environment variables

Set these for the intended environment in Vercel:

- `CASHFREE_CLIENT_ID`: Payment Gateway App ID.
- `CASHFREE_CLIENT_SECRET`: Payment Gateway Secret Key. Server-side only; never prefix with `NEXT_PUBLIC_`.
- `CASHFREE_ENV`: `sandbox` while testing, then `production` after Cashfree approves the live account.
- `CASHFREE_API_VERSION`: `2026-01-01`.
- `CASHFREE_ENABLED`: currently `true` in Production for the owner-authorized low-value live INR wallet top-up test. Keep it disabled if Cashfree has not approved the merchant account or if payment reconciliation fails.\n- `CASHFREE_SUPPORT_ENABLED`: leave unset or `false` until Cashfree confirms that voluntary AdmitOS support payments are approved for the merchant account; this is a separate feature flag from wallet top-ups.
- `ADMITOS_APP_URL`: `https://admitos.in` (optional; falls back to `BETTER_AUTH_URL` and then this production origin).

Do not store Cashfree credentials in GitHub, browser code, screenshots, or chat.

## Database migration

Apply `drizzle/0012_cashfree_payment_gateway.sql` to the production database before enabling Cashfree. From an environment with the correct `DATABASE_URL`, the repository's migration command is:

```bash
npm run db:migrate
```

The migration adds unique Cashfree order/payment identifiers and payment audit fields to the existing AdmitOS Money transaction table. It does not create a second wallet.

## Cashfree Dashboard

1. Use Payment Gateway API credentials, not Secure ID credentials.
2. Configure the website/domain according to the Payment Gateway dashboard's requirements.
3. Add webhook URL: `https://admitos.in/api/payments/cashfree/webhook`.
4. Subscribe to `PAYMENT_SUCCESS_WEBHOOK`.
5. Keep the webhook secret private; this integration verifies the Cashfree signature using the Payment Gateway Secret Key.
6. Use Sandbox credentials and webhook delivery for testing before switching to Production.

## Payment behaviour

- Only authenticated students can create orders or verify their own orders.
- The server sets the amount and INR currency, creates the Cashfree order, and returns only the payment session ID to the browser.
- The browser redirect is not trusted as proof of payment.
- Both the return flow and signed webhook independently retrieve the order and payment from Cashfree before crediting the existing INR ledger.
- A conditional state transition and unique ledger transaction constraint prevent duplicate credits.
- The integration does not currently issue tokens or enable donations/direct university checkout.

## Go-live checklist

- [ ] Cashfree has approved AdmitOS for the intended payment use case.
- [ ] Migration 0012 has been applied to the correct database.
- [ ] Sandbox checkout, webhook signature, duplicate delivery and amount mismatch tests pass.
- [ ] Production Payment Gateway credentials are configured in Vercel.
- [ ] Production webhook is registered and tested.
- [ ] `CASHFREE_ENV=production` and `CASHFREE_ENABLED=true` are set only after all checks pass.
- [ ] One controlled low-value live payment is reconciled in Cashfree and AdmitOS.


## AdmitOS support payments

The separate voluntary-support checkout is implemented but remains disabled until Cashfree confirms that the merchant account is approved for this use case. Set `CASHFREE_SUPPORT_ENABLED=true` for Production only after receiving that approval. Support transactions are recorded as donations and verified by the signed webhook / Cashfree order lookup; they do not credit the donor's AdmitOS wallet. Funds settle to the merchant's registered settlement bank account under the Cashfree settlement schedule. They are not routed to a personal bank account directly by the website.

## Withdrawals

User wallet withdrawals are intentionally unavailable until a separate Cashfree Payouts account is activated for the registered business, KYC is completed, a payout funding source is linked, and Payouts V2 production credentials and webhook configuration are provisioned. Payment Gateway credentials alone do not authorize payouts. Do not set a payout feature flag or expose live transfers until these checks and reconciliation tests are complete.
