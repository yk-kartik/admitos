"use client";
import { useState } from "react";

type AdminDestination = "/admin" | "/admin/community";

export default function AdminAuthenticator({
  configured,
  redirectTo = "/admin",
}: {
  configured: boolean;
  redirectTo?: AdminDestination;
}) {
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(configured);

  async function setup() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/2fa/setup", { method: "POST", credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not start authenticator setup.");
      setSecret(data.secret); setReady(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not start setup."); }
    finally { setBusy(false); }
  }
  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/2fa/verify", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Verification failed.");
      window.location.assign(redirectTo);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Verification failed."); }
    finally { setBusy(false); }
  }
  return <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-10 text-white">
    <section className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-900 p-7 shadow-2xl">
      <p className="text-xs font-bold tracking-[.22em] text-cyan-300">ADMITOS · ADMIN SECURITY</p>
      <h1 className="mt-3 text-2xl font-semibold">{configured ? "Verify your identity" : "Connect your authenticator"}</h1>
      <p className="mt-2 text-sm leading-6 text-slate-300">{configured ? "Enter the current six-digit code from your authenticator app to open your staff workspace." : "Admin access is protected by an authenticator app. Set it up once before entering the workspace."}</p>
      {!configured && !secret && <button onClick={() => void setup()} disabled={busy} className="mt-6 w-full rounded-xl bg-cyan-300 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50">{busy ? "Preparing…" : "Set up Google Authenticator"}</button>}
      {secret && <div className="mt-6 space-y-3 rounded-2xl border border-cyan-300/30 bg-slate-950 p-4">
        <p className="text-sm font-semibold">Add this setup key in Google Authenticator</p>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-300">
          <li>Open Google Authenticator and tap +.</li>
          <li>Choose Enter a setup key.</li>
          <li>Account name: AdmitOS Admin. Paste the key below.</li>
          <li>Choose Time based, then tap Add.</li>
        </ol>
        <code className="block break-all rounded-lg bg-slate-800 p-3 text-lg tracking-widest text-cyan-200">{secret}</code>
        <button type="button" onClick={() => void navigator.clipboard.writeText(secret)} className="text-sm font-semibold text-cyan-300 underline">Copy setup key</button>
        <p className="text-xs text-amber-200">Keep this key private. It will not be shown again after you leave this screen.</p>
      </div>}
      {ready && <form onSubmit={(event) => void verify(event)} className="mt-6 space-y-3">
        <label htmlFor="admin-totp" className="block text-sm font-medium text-slate-200">6-digit authenticator code</label>
        <input id="admin-totp" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required className="w-full rounded-xl border border-white/15 bg-slate-950 px-4 py-3 text-center text-2xl tracking-[.45em] text-white outline-none focus:border-cyan-300" placeholder="000000" />
        <button type="submit" disabled={busy || code.length !== 6} className="w-full rounded-xl bg-cyan-300 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50">{busy ? "Verifying…" : "Verify and open admin"}</button>
      </form>}
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-950 p-3 text-sm text-rose-200">{error}</p>}
      <p className="mt-6 text-center text-xs text-slate-500">Student sign-in and public AdmitOS pages are unchanged.</p>
    </section>
  </main>;
}
