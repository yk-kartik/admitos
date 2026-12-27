import "server-only";
import type { PricingConfig } from "@/lib/pricing";

function roundLocalCurrency(amount: number, currency: string) {
  const configuredDigits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
  const digits = typeof configuredDigits === "number" ? configuredDigits : 2;
  const factor = 10 ** Math.min(4, digits);
  return Math.max(1 / factor, Math.round(amount * factor) / factor);
}

export type CheckoutPrice = {
  packageId: string;
  packageName: string;
  localAmount: number;
  localCurrency: string;
  inrAmount: number;
  inrAmountMinor: number;
  localPerINR: number;
  fxDate: string;
  countryCode: string;
};

export async function getPackageCheckoutPrice(config: PricingConfig, packageId: string, countryCode: string): Promise<CheckoutPrice> {
  const country = config.countries.find((item) => item.code === countryCode) ??
    config.countries.find((item) => item.code === "IN");
  const item = config.packages.find((candidate) => candidate.id === packageId);
  if (!country || !item) throw new Error("This package is not available for your country.");

  const manual = country.localPrices?.[item.id];
  let localPerINR = 1;
  let fxDate = new Date().toISOString().slice(0, 10);
  if (country.currency !== "INR") {
    const response = await fetch("https://api.frankfurter.dev/v2/rates?base=INR", {
      cache: "no-store", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Live exchange rates are temporarily unavailable. Please try again.");
    const rows = await response.json() as Array<{ quote?: string; rate?: number; date?: string }>;
    const row = rows.find((candidate) => candidate.quote === country.currency &&
      typeof candidate.rate === "number" && Number.isFinite(candidate.rate) && candidate.rate > 0);
    if (!row?.rate) throw new Error("Live exchange rate is unavailable for " + country.currency + ". Checkout is temporarily unavailable.");
    localPerINR = row.rate;
    fxDate = row.date ?? fxDate;
  }

  const localAmount = roundLocalCurrency(
    typeof manual === "number" && Number.isFinite(manual) && manual > 0
      ? manual
      : item.basePriceINR * country.multiplier * localPerINR,
    country.currency,
  );
  const inrAmount = Math.round((localAmount / localPerINR) * 100) / 100;
  const inrAmountMinor = Math.round(inrAmount * 100);
  if (!Number.isSafeInteger(inrAmountMinor) || inrAmountMinor < 100 || inrAmountMinor > 10000000) {
    throw new Error("The converted checkout amount is outside the supported payment range.");
  }

  return {
    packageId: item.id,
    packageName: item.name,
    localAmount,
    localCurrency: country.currency,
    inrAmount: inrAmountMinor / 100,
    inrAmountMinor,
    localPerINR,
    fxDate,
    countryCode: country.code,
  };
}
