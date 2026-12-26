import "server-only";
import { sql } from "drizzle-orm";
import defaults from "@/config/country-pricing.json";
import applicationPackages from "@/config/application-packages.json";
import { getDatabase } from "@/db/client";

export type PricingConfig = {
  version: number;
  status: string;
  source: string;
  sourceUrl: string;
  pricingMultipliers: { low: number; lower: number; upper: number; high: number };
  baseReferencePricesINR: Record<"starter" | "basic" | "plus" | "pro", number>;
  rounding: string;
  packages: Array<{ id: "starter" | "basic" | "plus" | "pro"; name: string; applications: number; tokens: number; basePriceINR: number }>;
  countries: Array<{
    code: string;
    name: string;
    currency: string;
    incomeTier: "low" | "lower" | "upper" | "high";
    multiplier: number;
    referencePricesINR: Record<"starter" | "basic" | "plus" | "pro", number>;
    localPrices?: Partial<Record<"starter" | "basic" | "plus" | "pro", number>>;
    priceStatus: string;
  }>;
};

export const defaultPricingConfig = {
  ...defaults,
  packages: applicationPackages.packages.map((item) => ({ id: item.id, name: item.name, applications: item.applications, tokens: item.tokens, basePriceINR: item.referencePriceINR })),
} as unknown as PricingConfig;

export async function getPricingConfig(): Promise<{ config: PricingConfig; persisted: boolean }> {
  const db = getDatabase();
  if (!db) return { config: defaultPricingConfig, persisted: false };
  try {
    const rows = await db.execute(sql`
      SELECT config FROM admitos_pricing_settings WHERE id = 'default' LIMIT 1
    `) as unknown as Array<{ config: PricingConfig }>;
    return rows[0]?.config
      ? { config: rows[0].config, persisted: true }
      : { config: defaultPricingConfig, persisted: false };
  } catch {
    return { config: defaultPricingConfig, persisted: false };
  }
}

export function validatePricingConfig(value: unknown): value is PricingConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const config = value as Partial<PricingConfig>;
  const packageIds = ["starter", "basic", "plus", "pro"] as const;
  const tiers = ["low", "lower", "upper", "high"];
  const positive = (n: unknown) => Number.isSafeInteger(n) && Number(n) > 0 && Number(n) <= 100000000;
  const validLocalPrice = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 100000000;
  if (!config.pricingMultipliers || !config.baseReferencePricesINR || !Array.isArray(config.countries)) return false;
  if (!packageIds.every((id) => positive(config.baseReferencePricesINR?.[id]))) return false;
  if (!Array.isArray(config.packages) || config.packages.length !== 4 || !packageIds.every((id) => { const p = config.packages?.find((item) => item.id === id); return Boolean(p && positive(p.applications) && positive(p.tokens) && positive(p.basePriceINR)); })) return false;
  if (!tiers.every((tier) => Number.isFinite(config.pricingMultipliers?.[tier as keyof PricingConfig["pricingMultipliers"]]) &&
      Number(config.pricingMultipliers?.[tier as keyof PricingConfig["pricingMultipliers"]]) > 0 &&
      Number(config.pricingMultipliers?.[tier as keyof PricingConfig["pricingMultipliers"]]) <= 10)) return false;
  if (config.countries.length !== defaultPricingConfig.countries.length) return false;
  const originalCodes = new Set(defaultPricingConfig.countries.map((country) => country.code));
  const seen = new Set<string>();
  for (const country of config.countries) {
    if (!country || !originalCodes.has(country.code) || seen.has(country.code) ||
        !tiers.includes(country.incomeTier) || !Number.isFinite(country.multiplier) ||
        country.multiplier <= 0 || country.multiplier > 10 ||
        !packageIds.every((id) => positive(country.referencePricesINR?.[id])) ||
        (country.localPrices !== undefined && (!country.localPrices || typeof country.localPrices !== "object" ||
          Object.entries(country.localPrices).some(([id, price]) => !packageIds.includes(id as (typeof packageIds)[number]) || !validLocalPrice(price))))) return false;
    seen.add(country.code);
  }
  const india = config.countries.find((country) => country.code === "IN");
  if (india && (india.incomeTier !== "low" || india.multiplier !== config.pricingMultipliers.low)) return false;
  return true;
}

export async function savePricingConfig(config: PricingConfig, adminUserId: string): Promise<void> {
  const db = getDatabase();
  if (!db) throw new Error("Database unavailable.");
  await db.execute(sql`
    INSERT INTO admitos_pricing_settings (id, config, updated_by, updated_at)
    VALUES ('default', ${JSON.stringify(config)}::jsonb, ${adminUserId}, now())
    ON CONFLICT (id) DO UPDATE SET
      config = EXCLUDED.config,
      updated_by = EXCLUDED.updated_by,
      updated_at = now()
  `);
}
