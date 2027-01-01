import { publicPageMetadata } from "@/lib/site-metadata";

export const metadata = publicPageMetadata(
  "/refunds-and-cancellations",
  "Refunds & Cancellations",
  "How to request cancellation or a refund for AdmitOS digital packages and wallet payments.",
);

export default function RefundsAndCancellationsPage() {
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "clamp(24px, 5vw, 56px)", lineHeight: 1.75 }}>
      <p style={{ fontSize: 11, letterSpacing: ".12em", fontWeight: 750, opacity: .65 }}>ADMITOS / POLICY</p>
      <h1 style={{ fontSize: "clamp(30px, 5vw, 42px)", fontWeight: 850, lineHeight: 1.15 }}>Refunds &amp; Cancellations Policy</h1>
      <p style={{ opacity: .7, fontSize: 13 }}>Effective date: 27 December 2026</p>
      <p>This policy applies to payments made directly to AdmitOS for digital application packages and wallet funding. University application fees and payments made to universities or other third parties are not collected by AdmitOS and must be addressed to the relevant recipient.</p>

      <h2>1. Before payment</h2>
      <p>You may leave checkout or abandon an unpaid order at any time. No payment is due for an order that has not been successfully paid. If a payment attempt fails or is cancelled by the payment provider, package benefits and wallet funds are not credited.</p>

      <h2>2. Eligible refund situations</h2>
      <p>You may contact us to request a review if:</p>
      <ul style={{ paddingLeft: 22 }}>
        <li>you were charged more than once for the same order;</li>
        <li>your payment was successful but the corresponding wallet balance or package benefits were not credited;</li>
        <li>a payment was unauthorised or processed in error;</li>
        <li>a material technical failure prevented delivery of the purchased digital service; or</li>
        <li>a refund is required under applicable law.</li>
      </ul>
      <p>For a package whose benefits have already been credited or used, a change-of-mind refund is generally not available. Requests involving unused package entitlements may be reviewed individually, subject to payment-provider rules and applicable law. This does not limit any non-waivable consumer rights.</p>

      <h2>3. Wallet top-ups</h2>
      <p>If a wallet top-up is successfully paid but not credited, contact us so we can verify the order. Requests to refund wallet funds that remain unused may be reviewed individually. Amounts already spent on AdmitOS services are generally not refundable except where required by law or where the charge was made in error.</p>

      <h2>4. How to request a refund</h2>
      <p>Email <a href="mailto:support@admitos.in?subject=AdmitOS%20Refund%20Request" style={{ textDecoration: "underline" }}>support@admitos.in</a> with the subject “AdmitOS Refund Request”. Include:</p>
      <ul style={{ paddingLeft: 22 }}>
        <li>your AdmitOS account email;</li>
        <li>the AdmitOS order or transaction reference;</li>
        <li>the payment date and amount in INR;</li>
        <li>the payment provider reference or transaction ID, if available; and</li>
        <li>a short explanation of the issue.</li>
      </ul>
      <p>Please do not email card numbers, CVV, UPI PINs, passwords or OTPs. We may ask for reasonable information needed to verify the transaction and prevent fraud.</p>

      <h2>5. Review and refund processing</h2>
      <p>We will review the request and may verify the payment status with the payment provider. If approved, the refund will be initiated to the original payment method where supported. The time for the refunded amount to appear depends on the bank, card issuer, UPI app or payment provider and is outside AdmitOS’s control. We will communicate if further information is needed or if a request cannot be approved.</p>

      <h2>6. Cancellation after payment</h2>
      <p>Once a digital package has been successfully paid for and its benefits have been credited, the order is generally treated as fulfilled. If you need to cancel or believe the order was placed by mistake, contact us promptly before using the package. Cancellation and any refund will be assessed under this policy and applicable law.</p>

      <h2>7. University and third-party payments</h2>
      <p>AdmitOS does not refund university tuition, application fees, deposits, visa fees or any other amount paid directly to a university, government body or third-party provider. Contact that organisation for its own cancellation and refund rules.</p>

      <h2>8. Contact</h2>
      <p>For refund or cancellation support, email <a href="mailto:support@admitos.in" style={{ textDecoration: "underline" }}>support@admitos.in</a> or use our <Link href="/contact-us" style={{ textDecoration: "underline" }}>Contact Us</Link> page to raise a ticket.</p>
      <p style={{ fontSize: 12, opacity: .65, marginTop: 32 }}>This policy is subject to mandatory consumer-protection and payment-system requirements under applicable law.</p>
    </div>
  );
}
import Link from "next/link";
