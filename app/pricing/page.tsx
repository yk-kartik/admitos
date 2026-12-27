import { PublicPackagePricing } from "@/components/public-package-pricing";
import { publicPageMetadata } from "@/lib/site-metadata";

export const metadata = publicPageMetadata(
  "/pricing",
  "Products, Services & Pricing",
  "Explore AdmitOS student tools, digital application packages and India prices in INR.",
);

export default function PricingPage() {
  return (
    <main style={{ maxWidth: 1040, margin: "0 auto", padding: "clamp(24px, 5vw, 56px)", display: "grid", gap: 28 }}>
      <header>
        <p style={{ fontSize: 11, letterSpacing: ".12em", fontWeight: 750, opacity: .65 }}>ADMITOS / PRICING</p>
        <h1 style={{ fontSize: "clamp(30px, 5vw, 42px)", fontWeight: 850, margin: "8px 0" }}>Products, services &amp; pricing</h1>
        <p style={{ maxWidth: 760, lineHeight: 1.7, opacity: .78 }}>AdmitOS provides digital tools to help students organise and prepare their university journeys. The following India package prices are shown in Indian Rupees (INR). The final applicable price is displayed before checkout.</p>
      </header>
      <section style={{ display: "grid", gap: 14 }}>
        <div><h2 style={{ fontSize: 22, fontWeight: 800 }}>Digital application packages</h2><p style={{ fontSize: 14, opacity: .72 }}>Packages combine application submission allowances with Workspace tokens.</p></div>
        <PublicPackagePricing />
        <p style={{ fontSize: 12, opacity: .68 }}>Prices shown are the current India prices configured by AdmitOS. Package prices for other countries may differ and are shown in local currency where available. Any price change is shown before payment is placed.</p>
      </section>
      <section style={{ display: "grid", gap: 10 }}>
        <h2 style={{ fontSize: 22, fontWeight: 800 }}>Products and services included</h2>
        <ul style={{ paddingLeft: 22, lineHeight: 1.9 }}>
          <li><strong>University directory:</strong> browse and research university profiles, courses and available admissions information.</li>
          <li><strong>Application planning:</strong> organise application tasks, requirements, deadlines and supporting documents.</li>
          <li><strong>AI Advisor:</strong> ask study-abroad and admissions preparation questions. AI Advisor questions are currently free.</li>
          <li><strong>Application tools:</strong> prepare and organise application materials and track application progress.</li>
          <li><strong>AdmitOS Workforce / AI Mail Agent:</strong> supported email reading, connection and sending actions use Workspace tokens.</li>
          <li><strong>Student workspace:</strong> access budgeting, profile/document organisation and other available student tools.</li>
        </ul>
        <p style={{ fontSize: 13, opacity: .72 }}>University directory access and general planning tools may be available without purchasing a package. Specific features can depend on account eligibility, integrations and availability.</p>
      </section>
      <section style={{ border: "1px solid var(--border, #dedede)", borderRadius: 14, padding: 18, display: "grid", gap: 8 }}>
        <h2 style={{ fontSize: 19, fontWeight: 800, margin: 0 }}>Wallet add-money service</h2>
        <p style={{ fontSize: 14, lineHeight: 1.7, margin: 0 }}>Eligible signed-in users may add money to their AdmitOS wallet in INR. The amount is selected by the user at checkout, subject to the limits shown in the wallet. Wallet funds are for supported AdmitOS services, are not Workspace tokens, and cannot currently be withdrawn through AdmitOS.</p>
      </section>
      <p style={{ fontSize: 13, opacity: .72 }}>AdmitOS does not collect university application or tuition fees through these packages. University fees, third-party charges and any optional external services are separate unless explicitly stated at checkout.</p>
      <p style={{ fontSize: 13 }}>For questions about a product, package or charge, contact <a href="mailto:support@admitos.in" style={{ textDecoration: "underline" }}>support@admitos.in</a>.</p>
    </main>
  );
}
