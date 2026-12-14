"use client";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";

export default function ResetPasswordPage() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) { setMessage("This reset link is missing or invalid. Request a new one."); return; }
    if (password !== confirm) { setMessage("The passwords do not match."); return; }
    setPending(true);
    setMessage(null);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) setMessage(result.error.message || "This reset link is invalid or has expired. Request a new one.");
      else setMessage("Your password has been updated. You can now sign in.");
    } catch {
      setMessage("Password reset could not be completed. Please request a new link.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="workspace-page sign-in-workspace">
      <section className="section-card auth-panel auth-signed-in">
        <h1>Reset your password</h1>
        <p>Choose a new password for your AdmitOS account.</p>
        <form className="auth-form" onSubmit={submit}>
          <label>New password
            <input type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <label>Confirm new password
            <input type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={confirm} onChange={(event) => setConfirm(event.target.value)} />
          </label>
          {message && <p role="status" className="auth-error">{message}</p>}
          <button className="auth-primary-action" type="submit" disabled={pending}>{pending ? "Updating…" : "Update password"}</button>
        </form>
        <Link href="/sign-in">Back to sign in</Link>
      </section>
    </main>
  );
}
