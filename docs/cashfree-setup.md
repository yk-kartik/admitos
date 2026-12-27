# Cashfree Payment Gateway setup for AdmitOS

This integration supports INR wallet top-ups and direct application-package purchases. Package prices are displayed in the student's detected local currency, then converted to INR at checkout using the latest available Frankfurter reference rate. Cashfree receives an INR order; the card issuer may apply its own currency conversion or fees. This is not Cashfree multi-currency settlement pricing.

## Required Vercel environment variables

Set these for the intended environment in Vercel:

- `CASHFREE_CLIENT_ID`: Payment Gateway App ID.
- `CASHFREE_CLIENT_SECRET`: Payment Gateway Secret Key. Server-side only; never prefix with `NEXT_PUBLIC_`.
- `CASHFREE_ENV`: `sandbox` while testing, then `production` after Cashfree approves the live account.
- `CASHFREE_API_VERSION`: `2026-01-01`.
- `CASHFREE_ENABLED`: controls wallet top-ups and package checkout. Keep disabled if Cashfree has not approved the merchant account or reconciliation fails.
- `CASHFREE_SUPPORT_ENABLED`: leave unset or `false` until Cashfree confirms voluntary AdmitOS support payments are approved. This is a separate feature flag.
- `ADMITOS_APP_URL`: `https://admitos.in` (optional; falls back to `BETTER_AUTH_URL`).

Do not store Cashfree credentials in GitHub, browser code, screenshots, or chat.

## Database migrations

Apply all pending Drizzle migrations to the production database before deploying code that uses them. In particular:

- `0012_cashfree_payment_gateway.sql` adds unique Cashfree order/payment identifiers and payment audit fields.
- `0017_application_entitlements.sql` creates the purchased application-submission entitlement ledger.

The repository includes a manually dispatched GitHub Actions workflow named **Apply production database migrations**. It requires the explicit `confirm_production=yes` input and uses the GitHub Actions production `DATABASE_URL` secret. Do not run it until the production migration is intentionally approved.

## Cashfree Dashboard

1. Use Payment Gateway API credentials, not Secure ID credentials.
2. Configure and whitelist the production website/domain in Cashfree.
3. Add webhook URL: `https://www.admitos.in/api/payments/cashfree/webhook`.
4. Subscribe to `PAYMENT_SUCCESS_WEBHOOK`.
5. Keep credentials private; the integration verifies Cashfree's webhook signature with the Payment Gateway Secret Key.
6. Confirm international cards are enabled on the merchant account before advertising global card acceptance. Cashfree availability is subject to merchant approval and payment-method configuration.
7. Use Sandbox credentials and webhook delivery for testing before switching to Production.

## Payment behaviour

- Only authenticated students can create orders or verify their own orders.
- Package ID, country pricing, and current FX conversion are revalidated on the server; the browser cannot choose the payable INR amount.
- The exact rounded local display price, currency, country, FX rate/date, package allowances, and INR amount are snapshotted on the transaction.
- Cashfree receives an INR order. The local display currency is not the order currency.
- Browser redirects are not trusted as proof of payment.
- Both the return flow and signed webhook retrieve the order and payment from Cashfree before fulfilling it.
- Package fulfilment is atomic and idempotent: confirmed purchases add Workspace tokens and application-submission entitlements once.
- Each account has 5 free submitted applications. Additional submissions consume purchased application entitlements when the application status changes to `Submitted`.
- The wallet top-up ledger remains separate from package benefits. Direct package checkout does not require wallet top-up.
- AI Advisor questions remain free; package Workspace tokens apply to metered Workforce actions.

## Go-live checklist

- [ ] Cashfree has approved AdmitOS for the intended payment use case.
- [ ] Migrations 0012 and 0017 are applied to the correct production database.
- [ ] Sandbox checkout, webhook signature, duplicate delivery, amount mismatch, and package fulfilment tests pass.
- [ ] Production Payment Gateway credentials are configured in Vercel.
- [ ] Production webhook is registered and tested.
- [ ] International cards are enabled in Cashfree if global card acceptance is required.
- [ ] One controlled low-value live payment is reconciled in Cashfree and AdmitOS.

## AdmitOS support payments

The separate voluntary-support checkout is implemented but remains disabled until Cashfree confirms that the merchant account is approved for this use case. Set `CASHFREE_SUPPORT_ENABLED=true` for Production only after receiving that approval. Support transactions are recorded as donations and do not credit the donor's AdmitOS wallet. Funds settle to the merchant's registered settlement bank account under Cashfree's settlement schedule.

## Withdrawals

User wallet withdrawals remain unavailable until a separate Cashfree Payouts account is activated for the registered business, KYC is completed, a payout funding source is linked, and Payouts V2 production credentials and webhook configuration are provisioned. Payment Gateway credentials alone do not authorize payouts. Do not expose live transfers until these checks and reconciliation tests are complete.
