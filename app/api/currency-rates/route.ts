import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CURRENCY_CODE = /^[A-Z]{3}$/;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const base = (searchParams.get("base") ?? "USD").toUpperCase();
  if (!CURRENCY_CODE.test(base)) {
    return NextResponse.json({ error: "A valid three-letter base currency is required." }, { status: 400 });
  }

  try {
    const upstream = await fetch(`https://api.frankfurter.dev/v2/rates?base=${encodeURIComponent(base)}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!upstream.ok) {
      return NextResponse.json({ error: "Exchange rates are temporarily unavailable." }, { status: 502 });
    }
    const rows = await upstream.json() as Array<{ date?: string; base?: string; quote?: string; rate?: number }>;
    const rates: Record<string, number> = { [base]: 1 };
    let date: string | null = null;
    for (const row of rows) {
      if (row.quote && typeof row.rate === "number" && Number.isFinite(row.rate)) rates[row.quote] = row.rate;
      if (row.date && (!date || row.date > date)) date = row.date;
    }
    if (Object.keys(rates).length < 2) {
      return NextResponse.json({ error: "No exchange-rate data was returned." }, { status: 502 });
    }
    return NextResponse.json({ base, date, rates, source: "Frankfurter" }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch {
    return NextResponse.json({ error: "Could not reach the exchange-rate provider." }, { status: 503 });
  }
}
