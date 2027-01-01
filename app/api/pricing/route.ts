import { getPricingConfig } from "@/lib/pricing";
import { resolvePricingCountryCode } from "@/lib/pricing-country";

export const dynamic = "force-dynamic";

type RateRow = { quote?: string; rate?: number; date?: string };

function roundLocal(amount: number, currency: string) {
  const configuredDigits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
  const digits = typeof configuredDigits === "number" ? configuredDigits : 2;
  const factor = 10 ** Math.min(4, digits);
  return Math.max(1 / factor, Math.round(amount * factor) / factor);
}

export async function GET(request: Request) {
  const { config } = await getPricingConfig();
  const countryCode = resolvePricingCountryCode(request.headers);
  if (!countryCode) return Response.json({ error: { message: "Country pricing is unavailable for this request." } }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const country = config.countries.find((item) => item.code === countryCode);
  if (!country) return Response.json({ error: { message: "Country pricing is unavailable." } }, { status: 503 });

  const rates: Record<string, number> = { INR: 1 };
  let rateDate: string | null = null;
  try {
    const response = await fetch("https://api.frankfurter.dev/v2/rates?base=INR", {
      cache: "no-store", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const rows = await response.json() as RateRow[];
      for (const row of rows) {
        if (row.quote && typeof row.rate === "number" && Number.isFinite(row.rate) && row.rate > 0) rates[row.quote] = row.rate;
        if (row.date && (!rateDate || row.date > rateDate)) rateDate = row.date;
      }
    }
  } catch {
    // Admin-entered local prices remain usable when the FX provider is unavailable.
  }

  const packages = config.packages.map((item) => {
    const manual = country.localPrices?.[item.id];
    const fxRate = rates[country.currency];
    const converted = typeof manual === "number" && Number.isFinite(manual) && manual > 0
      ? roundLocal(manual, country.currency)
      : typeof fxRate === "number" ? roundLocal(item.basePriceINR * country.multiplier * fxRate, country.currency) : null;
    return { id: item.id, name: item.name, applications: item.applications, tokens: item.tokens, price: converted };
  });
  return Response.json({
    data: {
      country: { code: country.code, name: country.name, currency: country.currency },
      packages,
      fxDate: rateDate,
      fxSource: "Frankfurter",
      localPricesAdminManaged: true,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
