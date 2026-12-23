export const revalidate = 43200;

export async function GET() {
  try {
    const response = await fetch("https://api.frankfurter.dev/v1/latest?base=GBP&symbols=INR", {
      next: { revalidate: 43200 },
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return Response.json({ error: "Exchange-rate provider is unavailable." }, { status: 503 });
    const payload = await response.json() as { date?: string; rates?: { INR?: number } };
    const rate = payload.rates?.INR;
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
      return Response.json({ error: "A valid GBP to INR rate was not returned." }, { status: 503 });
    }
    return Response.json({ base: "GBP", target: "INR", rate, date: payload.date ?? null }, {
      headers: { "Cache-Control": "public, s-maxage=43200, stale-while-revalidate=3600" },
    });
  } catch {
    return Response.json({ error: "Exchange-rate provider is unavailable." }, { status: 503 });
  }
}
