export function parseDurationYears(duration: string | null | undefined): number | null {
  if (!duration) return null;
  const match = duration.match(/(\d+(?:\.\d+)?)\s*(?:-|to)?\s*(years?|yrs?|months?|mos?)/i);
  if (!match) return null;
  const quantity = Number(match[1]);
  const years = /^(?:months?|mos?)$/i.test(match[2]) ? quantity / 12 : quantity;
  return Number.isFinite(years) && years > 0 && years <= 10 ? years : null;
}

export function parseTuition(value: string | null | undefined): { amount: number; currency: string } | null {
  if (!value || /not provided|unknown|tbc|varies|mock/i.test(value)) return null;
  const currency = /£|\bGBP\b/i.test(value) ? "GBP"
    : /€|\bEUR\b/i.test(value) ? "EUR"
    : /\$|\bUSD\b/i.test(value) ? "USD"
    : /₹|\bINR\b/i.test(value) ? "INR"
    : /\bCAD\b/i.test(value) ? "CAD"
    : /\bAUD\b/i.test(value) ? "AUD"
    : /\bNZD\b/i.test(value) ? "NZD"
    : /\bSGD\b/i.test(value) ? "SGD"
    : null;
  const numeric = value.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  if (!currency || !numeric) return null;
  const amount = Number(numeric[0]);
  return Number.isFinite(amount) && amount > 0 ? { amount, currency } : null;
}
