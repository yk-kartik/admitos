# AdmitOS country pricing policy

The pricing proposal is configured in `config/country-pricing.json` for all 192 countries in the signup country list.

## Multipliers
- Low income: 1x
- Lower-middle income: 1.5x
- Upper-middle income: 2x
- High income: 3x
- India is intentionally overridden to the low-income 1x tier.

## Base INR reference prices
- Starter (1 application + 10,000 Workspace tokens): INR 20
- Basic (3 applications + 35,000 Workspace tokens): INR 50
- Plus (5 applications + 60,000 Workspace tokens): INR 90
- Pro (10 applications + 150,000 Workspace tokens): INR 150

The country config contains each country's tier, multiplier, and proposed INR-equivalent reference price. Counts: {"low":22,"upper":57,"high":60,"lower":43,"manual_review":10}.

## Important billing status
All prices remain proposals. INR-equivalent references are NOT local currency prices. Do not show them with a foreign currency symbol or enable checkout until exchange-rate conversion, customer-friendly rounding, supported currency coverage, server-side price validation, and provider settlement/fees are reviewed. Entries marked REVIEW_REQUIRED need an explicit classification decision before use.

The verified Admin Dashboard now includes a persistent pricing editor for all four package prices and allowances, the four global income multipliers, and every country’s income tier and INR reference prices. The editor stores changes in the `admitos_pricing_settings` table introduced by migration `0016_admitos_pricing_settings`; run the production migration before saving edits. India remains fixed to the low-income tier.

New accounts retain 5 free successfully submitted applications and 0 free Workspace tokens. Workspace tokens are intended for email read/connect/send; AI Advisor questions remain free. Application entitlement and token-meter enforcement are separate work still required before selling packages.
