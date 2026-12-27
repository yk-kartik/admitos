import { ContactSupport } from "@/components/contact-support";
import { publicPageMetadata } from "@/lib/site-metadata";

export const metadata = publicPageMetadata(
  "/contact-us",
  "Contact Us",
  "Contact AdmitOS support by email or raise a support ticket.",
);
export const dynamic = "force-dynamic";

export default function ContactUsPage() {
  return <ContactSupport />;
}
