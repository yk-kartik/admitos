import { PublicPackagePricing } from "@/components/public-package-pricing";
import { publicPageMetadata } from "@/lib/site-metadata";

export const metadata = publicPageMetadata(
  "/terms-and-conditions",
  "Terms & Conditions",
  "Terms governing use of the AdmitOS website, student tools and digital packages.",
);

export default function TermsAndConditionsPage() {
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "clamp(24px, 5vw, 56px)", lineHeight: 1.75 }}>
      <p style={{ fontSize: 11, letterSpacing: ".12em", fontWeight: 750, opacity: .65 }}>ADMITOS / LEGAL</p>
      <h1 style={{ fontSize: "clamp(30px, 5vw, 42px)", fontWeight: 850, lineHeight: 1.15 }}>Terms &amp; Conditions</h1>
      <p style={{ opacity: .7, fontSize: 13 }}>Effective date: 27 December 2026</p>
      <p>These Terms &amp; Conditions govern your access to and use of the AdmitOS website, account, student workspace, digital tools and paid packages. By accessing or using AdmitOS, you agree to these terms. If you do not agree, do not use the services.</p>

      <h2>1. About AdmitOS and our services</h2>
      <p>AdmitOS is a digital student-support platform. Depending on availability and your account, services may include a university directory, university and course research, admissions information, application planning, document organisation, AI-assisted preparation, email workflow tools, budgeting tools, student community features and a digital wallet for supported AdmitOS services.</p>
      <p>AdmitOS is not a university, admissions authority, immigration adviser, bank or payment institution. We do not guarantee admission, scholarships, visas, employment, a particular academic outcome or the accuracy/completeness of third-party university information. Universities and other third parties make their own decisions and may change their requirements without notice.</p>

      <h2>2. Products and INR pricing</h2>
      <p>AdmitOS offers optional digital application packages. Current India prices are displayed below in Indian Rupees (INR). Package entitlements are credited to the account associated with the successful order.</p>
      <div style={{ margin: "18px 0" }}><PublicPackagePricing /></div>
      <p>The Starter, Basic, Plus and Pro packages provide the application submission allowances and Workspace token quantities shown on the pricing page and at checkout. Workspace tokens are usage units for eligible AdmitOS Workforce / AI Mail Agent actions; they are not cash, stored value, transferable property or redeemable for money. AI Advisor questions are currently free.</p>
      <p>Prices and package contents may be updated. The price and entitlements shown at the final checkout step before payment are the terms for that order. Country-specific prices may differ. Any applicable taxes or additional charges will be disclosed at checkout where required.</p>
      <p>Eligible users may also add INR funds to the AdmitOS wallet in the amounts and within the limits displayed at checkout. Wallet funds are separate from package tokens and may only be used for supported AdmitOS services. Wallet withdrawals are not currently available.</p>

      <h2>3. Accounts and acceptable use</h2>
      <p>You must provide accurate account information, keep your sign-in credentials and verification codes confidential, and promptly notify us if you suspect unauthorised access. You are responsible for activity carried out through your account, except where applicable law provides otherwise.</p>
      <p>You must not misuse the platform, interfere with its security or operation, upload unlawful or harmful material, impersonate another person, attempt unauthorised access, abuse email integrations, or use AdmitOS in violation of applicable laws or third-party terms.</p>

      <h2>4. Applications, information and AI tools</h2>
      <p>You are responsible for reviewing all application information, documents, statements and submissions before sending them to a university or other third party. AI-generated content may be incomplete or incorrect and must be checked by you. Unless a feature expressly says otherwise, AdmitOS helps you prepare and organise information; it does not submit applications or make decisions on your behalf.</p>
      <p>University information, course catalogues, exchange rates, email services and other integrations may be provided by third parties. Their availability, accuracy and terms are outside our control. We may correct, update, suspend or remove information or features when reasonably necessary.</p>

      <h2>5. Payments and order confirmation</h2>
      <p>Payments are processed through the payment options presented at checkout. An order is not treated as paid merely because a payment page was opened or a redirect occurred. Wallet funds or package benefits are credited only after the payment is confirmed by the payment provider and verified by AdmitOS.</p>
      <p>Do not share your card number, CVV, UPI PIN, password or one-time password with AdmitOS support. Payment credentials should only be entered in the secure payment provider interface.</p>

      <h2>6. Cancellation and refunds</h2>
      <p>Refund and cancellation requests are handled under our <Link href="/refunds-and-cancellations" style={{ textDecoration: "underline" }}>Refunds &amp; Cancellations Policy</Link>. Nothing in these terms limits rights that cannot legally be excluded under applicable consumer-protection law.</p>

      <h2>7. Intellectual property and user content</h2>
      <p>AdmitOS and its software, branding, design and original content are owned by or licensed to AdmitOS and are protected by applicable intellectual-property laws. You retain rights in content you submit, while allowing us to process it only as reasonably needed to provide, secure and improve the services and to respond to your requests, subject to our applicable privacy disclosures.</p>

      <h2>8. Availability and changes</h2>
      <p>We may update, modify or discontinue parts of the service for maintenance, security, legal, operational or product reasons. We will take reasonable steps to keep the platform available, but uninterrupted or error-free service is not guaranteed.</p>

      <h2>9. Liability</h2>
      <p>To the maximum extent permitted by law, AdmitOS is not liable for indirect or consequential loss, loss caused by third-party services, or decisions made by universities or other independent organisations. Nothing in these terms excludes liability that cannot be excluded under applicable law, including liability for fraud or wilful misconduct where exclusion is prohibited.</p>

      <h2>10. Governing law and contact</h2>
      <p>These terms are governed by the laws of India, without limiting mandatory consumer rights available to you. Disputes will be subject to the jurisdiction of competent courts in India, as permitted by applicable law.</p>
      <p>For questions, complaints or support, email <a href="mailto:support@admitos.in" style={{ textDecoration: "underline" }}>support@admitos.in</a> or visit our <Link href="/contact-us" style={{ textDecoration: "underline" }}>Contact Us</Link> page.</p>
      <p style={{ fontSize: 12, opacity: .65, marginTop: 32 }}>These terms are published for AdmitOS service transparency. They do not replace legal advice or any mandatory rights under applicable law.</p>
    </div>
  );
}
import Link from "next/link";
