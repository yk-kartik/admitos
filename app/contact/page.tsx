import { permanentRedirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default function ContactPage() {
  permanentRedirect("/contact-us");
}
