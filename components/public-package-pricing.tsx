import { getPricingConfig } from "@/lib/pricing";

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export async function PublicPackagePricing() {
  const { config } = await getPricingConfig();
  const india = config.countries.find((country) => country.code === "IN");
  const packages = config.packages.map((item) => ({
    ...item,
    price: india?.localPrices?.[item.id] ?? item.basePriceINR * (india?.multiplier ?? 1),
  }));

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 14 }}>
      {packages.map((item) => (
        <article key={item.id} style={{ border: "1px solid var(--border, #dedede)", borderRadius: 14, padding: 18, display: "grid", gap: 9, background: "var(--card, transparent)" }}>
          <h3 style={{ fontSize: 18, fontWeight: 750, margin: 0 }}>{item.name}</h3>
          <p style={{ fontSize: 28, fontWeight: 800, margin: 0 }}>{inr.format(item.price)}</p>
          <p style={{ fontSize: 13, opacity: .72, margin: 0 }}>India price · INR</p>
          <ul style={{ paddingLeft: 19, margin: 0, display: "grid", gap: 6, fontSize: 14 }}>
            <li>{item.applications} application submission{item.applications === 1 ? "" : "s"}</li>
            <li>{item.tokens.toLocaleString("en-IN")} Workspace tokens</li>
          </ul>
        </article>
      ))}
    </div>
  );
}
