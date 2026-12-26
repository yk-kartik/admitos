import { getPricingConfig } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await getPricingConfig();
  return Response.json({ data: result.config, persisted: result.persisted }, { headers: { "Cache-Control": "no-store" } });
}
