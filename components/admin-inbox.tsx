"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type Submission = {
  id: string;
  type: "university_request" | "feedback";
  universityName: string;
  country: string | null;
  submitterName: string | null;
  submitterEmail: string | null;
  feedback: string | null;
  status: "new" | "reviewing" | "approved" | "rejected";
  createdAt: string;
};

const statusLabels: Record<Submission["status"], string> = {
  new: "New",
  reviewing: "Under review",
  approved: "Approved",
  rejected: "Rejected",
};

export function AdminInbox({ adminEmail }: { adminEmail: string }) {
  const [items, setItems] = useState<Submission[]>([]);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/community-submissions", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not load inbox.");
      setItems(result.data as Submission[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load inbox.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const visible = useMemo(() => items.filter((item) => {
    const matchesType = filter === "all" || item.type === filter;
    const searchable = [item.universityName, item.country, item.submitterName, item.submitterEmail, item.feedback].join(" ").toLowerCase();
    return matchesType && searchable.includes(query.toLowerCase());
  }), [items, filter, query]);

  async function updateStatus(id: string, status: Submission["status"]) {
    setError("");
    try {
      const response = await fetch("/api/community-submissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not update status.");
      setItems((current) => current.map((item) => item.id === id ? { ...item, status } : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update status.");
    }
  }

  function exportCsv() {
    const columns = ["type", "universityName", "country", "submitterName", "submitterEmail", "feedback", "status", "createdAt"];
    const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const csv = [columns.join(","), ...visible.map((item) => columns.map((key) => escape(item[key as keyof Submission])).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "admitos-community-submissions.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const newCount = items.filter((item) => item.status === "new").length;
  const requestCount = items.filter((item) => item.type === "university_request").length;
  const feedbackCount = items.filter((item) => item.type === "feedback").length;

  return (
    <section style={{ maxWidth: 1120, margin: "0 auto", padding: "28px 20px 60px", color: "var(--foreground, #172033)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
        <div>
          <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: ".12em", opacity: .6, marginBottom: 8 }}>ADMITOS / ADMIN</p>
          <h1 style={{ fontSize: 30, fontWeight: 750, letterSpacing: "-.04em" }}>Community inbox</h1>
          <p style={{ opacity: .68, marginTop: 6 }}>Signed in as {adminEmail}. Review university requests and student feedback.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/admin/payments" style={{ ...buttonStyle, textDecoration: "none" }}>Payment approvals</Link>
          <Link href="/admin/community" style={{ ...buttonStyle, textDecoration: "none" }}>Community moderation</Link>
          <Link href="/admin/support" style={{ ...buttonStyle, textDecoration: "none" }}>Support tickets</Link>
          <button type="button" onClick={() => void refresh()} style={buttonStyle}>Refresh</button>
          <button type="button" onClick={exportCsv} disabled={!visible.length} style={buttonStyle}>Export CSV</button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, margin: "24px 0" }}>
        <Metric label="Total submissions" value={items.length} />
        <Metric label="New" value={newCount} />
        <Metric label="University requests" value={requestCount} />
        <Metric label="Feedback" value={feedbackCount} />
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search university, email or feedback..." aria-label="Search submissions" style={{ ...inputStyle, flex: "1 1 260px" }} />
        <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter submission type" style={inputStyle}>
          <option value="all">All submissions</option>
          <option value="university_request">University requests</option>
          <option value="feedback">Student feedback</option>
        </select>
      </div>

      {error && <p role="alert" style={{ padding: 12, borderRadius: 10, background: "#fff1f0", color: "#a12b24", marginBottom: 14 }}>{error}</p>}
      {loading ? <p style={{ padding: 30, opacity: .7 }}>Loading submissions...</p> : visible.length === 0 ? (
        <div style={{ padding: 36, textAlign: "center", border: "1px solid var(--border, #e5e7eb)", borderRadius: 16 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>No submissions found</h2>
          <p style={{ opacity: .65, marginTop: 6 }}>New university requests and feedback will appear here.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {visible.map((item) => (
            <article key={item.id} style={{ border: "1px solid var(--border, #e5e7eb)", borderRadius: 16, padding: 18, background: "var(--card, #fff)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 750, letterSpacing: ".08em", textTransform: "uppercase", opacity: .6 }}>{item.type === "university_request" ? "University request" : "Student feedback"}</span>
                  <h2 style={{ fontSize: 19, fontWeight: 700, marginTop: 4 }}>{item.universityName}{item.country ? `, ${item.country}` : ""}</h2>
                </div>
                <select value={item.status} onChange={(event) => void updateStatus(item.id, event.target.value as Submission["status"])} aria-label={`Status for ${item.universityName}`} style={inputStyle}>
                  {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              {(item.submitterName || item.submitterEmail) && <p style={{ marginTop: 10, fontSize: 13, opacity: .72 }}>{[item.submitterName, item.submitterEmail].filter(Boolean).join(" · ")}</p>}
              {item.feedback && <p style={{ marginTop: 12, lineHeight: 1.65, whiteSpace: "pre-wrap" }}>{item.feedback}</p>}
              <p style={{ marginTop: 14, fontSize: 12, opacity: .55 }}>{new Date(item.createdAt).toLocaleString()}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <div style={{ padding: 16, border: "1px solid var(--border, #e5e7eb)", borderRadius: 14, background: "var(--card, #fff)" }}>
    <p style={{ fontSize: 12, opacity: .62 }}>{label}</p>
    <p style={{ fontSize: 26, fontWeight: 750, marginTop: 5 }}>{value}</p>
  </div>;
}

const buttonStyle = { border: "1px solid var(--border, #d8dce5)", borderRadius: 10, padding: "10px 14px", fontWeight: 650, fontSize: 13, background: "var(--card, #fff)", cursor: "pointer" } as const;
const inputStyle = { border: "1px solid var(--border, #d8dce5)", borderRadius: 10, padding: "10px 12px", fontSize: 13, background: "var(--card, #fff)", color: "inherit", minWidth: 170 } as const;
