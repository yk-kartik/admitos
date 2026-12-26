# AdmitOS country pricing policy

The pricing proposal is configured in `config/country-pricing.json` for all 192 countries in the signup country list. Persisted admin edits are stored in `admitos_pricing_settings`.

## Admin-only income tiers and multipliers
- Low income: 1x
- Lower-middle income: 1.5x
- Upper-middle income: 2x
- High income: 3x
- India is intentionally fixed to the low-income 1x tier.

Income tiers and multipliers are only exposed in the verified Admin Dashboard. The public pricing API returns only the visitor's detected country, currency, and package prices; it does not expose the global multiplier table or the full country classification list.

## Base INR reference prices
- Starter (1 application + 10,000 Workspace tokens): INR 20
- Basic (3 applications + 35,000 Workspace tokens): INR 50
- Plus (5 applications + 60,000 Workspace tokens): INR 90
- Pro (10 applications + 150,000 Workspace tokens): INR 150

## Country-local package prices
The Admin Dashboard lets the administrator edit Starter, Basic, Plus, and Pro prices independently for every country, in that country's configured ISO currency. The editor prefills supported currencies using the same Frankfurter exchange-rate source used by the Budget Calculator. The administrator can override any country/package price. Currencies not supplied by Frankfurter require a manual local-currency price before a reliable local price can be shown.

Public pricing uses Vercel's detected visitor country (India as fallback), and returns local-currency prices only. Frankfurter rates are reference rates, not guaranteed payment settlement rates. Prices remain display-only until package checkout, tax treatment, and provider currency support are separately enabled and tested.

## Persistence and billing status
The verified Admin Dashboard pricing editor requires migration `0016_admitos_pricing_settings` before edits can be saved persistently. Run the production database migration before editing prices.

Package checkout is not enabled. Country-local package prices are display-only; the existing Cashfree wallet top-up is INR-only. Do not imply that local-currency package checkout is available.

New accounts retain 5 free successfully submitted applications and 0 free Workspace tokens. Workspace tokens are intended for email read/connect/send; AI Advisor questions remain free. Application entitlement and token-meter enforcement are separate from wallet top-ups.
