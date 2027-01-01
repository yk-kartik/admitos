"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type Payment = {
  id: string;
  userId: string;
  userEmail: string | null;
  applicationId: string | null;
  kind: string;
  status: string;
  amountMinor: string;
  currency: string;
  title: string;
  reference: string | null;
  destinationUrl: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
};

const money = (minor: string, currency: string) => {
  const amount = Number(minor) / 100;
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount); }
  catch { return `${currency} ${amount.toFixed(2)}`; }
};

export function PaymentApprovals({ adminEmail }: { adminEmail: string }) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [filter, setFilter] = useState("needs_review");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/payments", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not load payments.");
      setPayments(result.data as Payment[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load payments.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const visible = useMemo(() => payments.filter((payment) =>
    filter === "all" || (filter === "needs_review" ? ["PENDING", "REPORTED"].includes(payment.status) : payment.status === filter)
  ), [payments, filter]);

  async function review(payment: Payment, action: "approve" | "reject") {
    const reason = window.prompt(action === "approve"
      ? "Enter the reason/evidence checked before confirming this university payment (min. 8 characters):"
      : "Enter why this payment report is being rejected (min. 8 characters):");
    if (reason === null) return;
    if (reason.trim().length < 8) { setError("Please enter an audit reason of at least 8 characters."); return; }
    setBusyId(payment.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/payments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: payment.id, action, reason: reason.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not update payment.");
      setNotice(action === "approve" ? "Payment report marked as confirmed." : "Payment report rejected.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update payment.");
    } finally { setBusyId(""); }
  }

  const pendingCount = payments.filter((payment) => ["PENDING", "REPORTED"].includes(payment.status)).length;
  const confirmedCount = payments.filter((payment) => payment.status === "CONFIRMED").length;

  return (
    <section style={{ maxWidth: 1120, margin: "0 auto", padding: "28px 20px 60px", color: "var(--foreground, #172033)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
        <div>
          <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: ".12em", opacity: .6, marginBottom: 8 }}>ADMITOS / ADMIN</p>
          <h1 style={{ fontSize: 30, fontWeight: 750, letterSpacing: "-.04em" }}>Payment approvals</h1>
          <p style={{ opacity: .68, marginTop: 6 }}>Signed in as {adminEmail}. Review student-reported university fee payments.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/admin" style={{ ...buttonStyle, textDecoration: "none" }}>Admin dashboard</Link>
          <button type="button" onClick={() => void refresh()} style={buttonStyle}>Refresh</button>
        </div>
      </div>

      <div style={{ padding: 13, borderRadius: 12, border: "1px solid var(--border, #e5e7eb)", marginTop: 20, fontSize: 13, lineHeight: 1.6 }}>
        <strong>Review safety:</strong> confirming a university fee report records an admin decision only. It does not move money, credit a wallet, or independently verify the university’s bank settlement. Check the reference and evidence through the university/payment provider before approving.
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, margin: "20px 0" }}>
        <Metric label="Total records" value={payments.length} />
        <Metric label="Needs review" value={pendingCount} />
        <Metric label="Confirmed reports" value={confirmedCount} />
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
        <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter payments" style={inputStyle}>
          <option value="needs_review">Needs review</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="FAILED">Rejected</option>
          <option value="all">All records</option>
        </select>
      </div>

      {error && <p role="alert" style={{ padding: 12, borderRadius: 10, background: "#fff1f0", color: "#a12b24", marginBottom: 14 }}>{error}</p>}
      {notice && <p role="status" style={{ padding: 12, borderRadius: 10, background: "var(--card, #f4f7fb)", marginBottom: 14 }}>{notice}</p>}
      {loading ? <p style={{ padding: 30, opacity: .7 }}>Loading payment records...</p> : visible.length === 0 ? (
        <div style={{ padding: 36, textAlign: "center", border: "1px solid var(--border, #e5e7eb)", borderRadius: 16 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>No payment records</h2>
          <p style={{ opacity: .65, marginTop: 6 }}>Student-reported university fee payments will appear here.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {visible.map((payment) => {
            const reviewable = ["PENDING", "REPORTED"].includes(payment.status) && payment.kind === "UNIVERSITY_FEE";
            return <article key={payment.id} style={{ border: "1px solid var(--border, #e5e7eb)", borderRadius: 16, padding: 18, background: "var(--card, #fff)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <p style={{ fontSize: 11, fontWeight: 750, letterSpacing: ".08em", opacity: .6 }}>{payment.kind.replaceAll("_", " ")}</p>
                  <h2 style={{ fontSize: 20, fontWeight: 750, marginTop: 4 }}>{payment.title}</h2>
                  <p style={{ fontSize: 22, fontWeight: 750, marginTop: 8 }}>{money(payment.amountMinor, payment.currency)}</p>
                </div>
                <span style={{ alignSelf: "flex-start", border: "1px solid var(--border, #d8dce5)", borderRadius: 999, padding: "6px 10px", fontSize: 12, fontWeight: 700 }}>{payment.status}</span>
              </div>
              <div style={{ display: "grid", gap: 5, marginTop: 14, fontSize: 13, opacity: .78 }}>
                <p>Student: {payment.userEmail || payment.userId}</p>
                {payment.applicationId && <p>Application ID: {payment.applicationId}</p>}
                <p>Reference: {payment.reference || "Not supplied"}</p>
                <p>Submitted: {new Date(payment.createdAt).toLocaleString()}</p>
                {payment.destinationUrl && <p>Portal: <a href={payment.destinationUrl} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>Open external portal</a></p>}
              </div>
              {reviewable && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
                <button type="button" disabled={busyId === payment.id} onClick={() => void review(payment, "approve")} style={buttonStyle}>Approve / confirm</button>
                <button type="button" disabled={busyId === payment.id} onClick={() => void review(payment, "reject")} style={buttonStyle}>Reject</button>
              </div>}
              {payment.kind !== "UNIVERSITY_FEE" && <p style={{ marginTop: 12, fontSize: 12, opacity: .65 }}>This transaction type is not eligible for manual approval in this workflow.</p>}
            </article>;
          })}
        </div>
      )}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <div style={{ padding: 16, border: "1px solid var(--border, #e5e7eb)", borderRadius: 14, background: "var(--card, #fff)" }}>
    <p style={{ fontSize: 12, opacity: .62 }}>{label}</p><p style={{ fontSize: 26, fontWeight: 750, marginTop: 5 }}>{value}</p>
  </div>;
}
const buttonStyle = { border: "1px solid var(--border, #d8dce5)", borderRadius: 10, padding: "10px 14px", fontWeight: 650, fontSize: 13, background: "var(--card, #fff)", color: "inherit", cursor: "pointer" } as const;
const inputStyle = { border: "1px solid var(--border, #d8dce5)", borderRadius: 10, padding: "10px 12px", fontSize: 13, background: "var(--card, #fff)", color: "inherit", minWidth: 170 } as const;
