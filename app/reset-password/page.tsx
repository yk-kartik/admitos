import { ResetPasswordWorkspace } from "@/components/reset-password-workspace";
import { noIndexMetadata } from "@/lib/site-metadata";

export const metadata = noIndexMetadata(
  "Reset password",
  "Choose a new password for your AdmitOS account.",
);

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  return <ResetPasswordWorkspace token={params.token ?? ""} />;
}
