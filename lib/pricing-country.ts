export function resolvePricingCountryCode(headers: Headers): string | null {
  const value=headers.get("x-vercel-ip-country")?.trim().toUpperCase();
  return value && /^[A-Z]{2}$/.test(value) ? value : null;
}
