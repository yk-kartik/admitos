"use client";

import Link from "next/link";

export function LegalFooter() {
  return (
    <footer style={{ borderTop: "1px solid var(--border, #dedede)", padding: "18px clamp(20px, 4vw, 40px)", color: "var(--muted, #777)", fontSize: 12 }}>
      <nav aria-label="Legal and support links" style={{ maxWidth: 1200, margin: "0 auto", display: "flex", flexWrap: "wrap", gap: "10px 20px", alignItems: "center" }}>
        <span>© {new Date().getFullYear()} AdmitOS</span>
        <Link href="/contact-us" style={{ color: "inherit" }}>Contact Us</Link>
        <Link href="/pricing" style={{ color: "inherit" }}>Pricing</Link>
        <Link href="/terms-and-conditions" style={{ color: "inherit" }}>Terms &amp; Conditions</Link>
        <Link href="/refunds-and-cancellations" style={{ color: "inherit" }}>Refunds &amp; Cancellations</Link>
      </nav>
    </footer>
  );
}
