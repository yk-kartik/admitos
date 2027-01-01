"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bot, CheckCircle2, Inbox, Loader2, Mail, RefreshCw, Send, Sparkles, Unplug } from "lucide-react";
import { HoldToConfirmButton } from "@/components/ui/premium-interactions";

type Account = { id: string; provider: string; email: string; status: string };
type Thread = { id: string; accountId: string; subject: string; snippet: string; participants: string[]; lastMessageAt: string | null; category: string; isRead: boolean };
type Message = { id: string; direction: string; fromAddress: string; toAddresses: string[]; subject: string; bodyText: string; receivedAt: string | null };
type Conversation = Thread & { messages: Message[] };
type Draft = { id: string; subject: string; bodyText: string };

export default function MailPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [accountResponse, threadResponse] = await Promise.all([fetch("/api/mail/accounts"), fetch("/api/mail/threads")]);
      if (!accountResponse.ok || !threadResponse.ok) throw new Error("Sign in to Admitos to access Mail.");
      const accountData = await accountResponse.json();
      const threadData = await threadResponse.json();
      setAccounts(accountData.accounts ?? []);
      setThreads(threadData.threads ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load mailbox."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const code = new URLSearchParams(window.location.search).get("error");
      if (code === "insufficient_credits") setError("You need at least 1 available Workspace credit to connect a new mailbox.");
      else if (code === "oauth_failed") setError("Gmail could not be connected. Please try again.");
      else if (code === "oauth_state") setError("The Gmail connection session expired. Please connect again.");
    }, 0);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timeout);
  }, [refresh]);

  const filtered = useMemo(() => threads.filter((thread) => [thread.subject, thread.snippet, ...(thread.participants ?? [])].join(" ").toLowerCase().includes(search.toLowerCase())), [threads, search]);

  function connect() { router.push("/api/mail/google/connect"); }
  async function disconnect(accountId: string) {

    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/mail/accounts/${accountId}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to disconnect mailbox.");
      setSelected(null); setDraft(null); setNotice("Mailbox disconnected and its synced data deleted."); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to disconnect mailbox."); }
    finally { setBusy(false); }
  }
  async function sync() {
    if (!accounts.length) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/mail/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: accounts[0].id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Sync failed.");
      setNotice(`Synced ${data.syncedThreads} conversations and imported ${data.importedMessages} messages.`);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Sync failed."); }
    finally { setBusy(false); }
  }
  async function openThread(thread: Thread) {
    setBusy(true); setError(""); setDraft(null);
    try {
      const response = await fetch(`/api/mail/threads/${thread.id}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to open conversation.");
      setSelected(data.thread);
      window.dispatchEvent(new Event("workspace-credits-updated"));
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to open conversation."); }
    finally { setBusy(false); }
  }
  async function generateDraft() {
    if (!selected) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/mail/threads/${selected.id}/draft`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Draft generation failed.");
      setDraft(data.draft);
      setNotice("AI draft created. Review and edit it before sending.");
    } catch (e) { setError(e instanceof Error ? e.message : "Draft generation failed."); }
    finally { setBusy(false); }
  }
  async function saveDraft() {
    if (!draft) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/mail/drafts/${draft.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject: draft.subject, bodyText: draft.bodyText }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to save draft.");
      setDraft(data.draft); setNotice("Draft saved.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save draft."); }
    finally { setBusy(false); }
  }
  async function sendDraft() {
    if (!draft || !window.confirm("Send this email reply now? Please make sure you have reviewed the recipient and message.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/mail/drafts/${draft.id}/send`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to send reply.");
      setNotice(`Reply sent to ${data.recipient}.`); setDraft(null);
      window.dispatchEvent(new Event("workspace-credits-updated"));
      if (selected) await openThread({ ...selected });
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to send reply."); }
    finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">ADMISSIONS WORKSPACE</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Admitos Mail</h1><p className="mt-2 max-w-2xl text-sm text-slate-600">Connect your mailbox, manage university conversations and prepare thoughtful replies with AI. Each email is charged once when opened; sending an email costs 1 credit. A new mailbox connection costs 1 credit. AI Advisor questions remain free.</p></div>
        <div className="flex flex-wrap gap-2">
          <Link href="/mail/agent" className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-700"><Bot size={16}/> Open AI Agent</Link>
          <button onClick={() => void refresh()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700"><RefreshCw size={16}/> Refresh</button>
          {accounts.length > 0 && <button disabled={busy} onClick={() => void sync()} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"><RefreshCw size={16}/> Sync inbox</button>}
          <button onClick={() => void connect()} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white"><Mail size={16}/> Connect Gmail</button>
        </div>
      </div>
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}
      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">Connected accounts</h2>
            {accounts.length === 0 ? <p className="mt-3 text-sm text-slate-500">No mailbox connected yet.</p> : accounts.map((account) => <div key={account.id} className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-3"><div className="min-w-0"><p className="truncate text-sm font-medium text-slate-800">{account.email}</p><p className="text-xs text-slate-500">Google · {account.status}</p></div><div className="flex shrink-0 items-center gap-2"><CheckCircle2 size={17} className="text-emerald-600"/><HoldToConfirmButton onConfirm={() => disconnect(account.id)} disabled={busy} label={`Hold to disconnect ${account.email}`} confirmLabel="Keep holding…" className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"><Unplug size={15}/></HoldToConfirmButton></div></div>)}
            <p className="mt-3 text-xs text-slate-500">Outlook support is planned for a later release. Use the disconnect icon beside this account to revoke access and delete its synced data.</p>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2"><Inbox size={17}/><h2 className="text-sm font-semibold text-slate-900">University conversations</h2><span className="ml-auto text-xs text-slate-500">{filtered.length}</span></div>
            <input aria-label="Search email or university" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search email or university" className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"/>
            <div className="mt-3 max-h-[620px] space-y-1 overflow-auto">
              {loading ? <div className="flex items-center gap-2 py-8 text-sm text-slate-500"><Loader2 size={16} className="animate-spin"/> Loading conversations…</div> : filtered.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No conversations yet. Connect Gmail and sync your inbox.</p> : filtered.map((thread) => <button key={thread.id} onClick={() => void openThread(thread)} className={`w-full rounded-xl p-3 text-left transition hover:bg-slate-50 ${selected?.id === thread.id ? "bg-indigo-50 ring-1 ring-indigo-100" : ""}`}><p className="truncate text-sm font-semibold text-slate-900">{thread.subject}</p><p className="mt-1 line-clamp-2 text-xs text-slate-500">{thread.snippet}</p><div className="mt-2 flex items-center justify-between gap-2"><span className="truncate text-[11px] text-slate-400">{thread.participants?.[0] ?? "University contact"}</span><span className="shrink-0 text-[11px] text-slate-400">{thread.lastMessageAt ? new Date(thread.lastMessageAt).toLocaleDateString() : ""}</span></div></button>)}
            </div>
          </section>
        </aside>
        <section className="min-h-[620px] rounded-2xl border border-slate-200 bg-white p-5">
          {!selected ? <div className="flex h-full min-h-[560px] flex-col items-center justify-center text-center"><div className="rounded-2xl bg-indigo-50 p-4 text-indigo-600"><Mail size={28}/></div><h2 className="mt-4 text-lg font-semibold text-slate-900">Your university inbox</h2><p className="mt-2 max-w-sm text-sm text-slate-500">Choose a conversation to read it, or connect Gmail to bring university replies into Admitos.</p></div> : <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4"><div className="min-w-0"><button onClick={() => setSelected(null)} className="mb-2 inline-flex items-center gap-1 text-xs text-slate-500"><ArrowLeft size={13}/> All conversations</button><h2 className="truncate text-xl font-semibold text-slate-950">{selected.subject}</h2><p className="mt-1 text-xs text-slate-500">{selected.participants.join(" · ")}</p></div><button disabled={busy} onClick={() => void generateDraft()} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-3 py-2.5 text-sm font-medium text-white disabled:opacity-50"><Sparkles size={15}/> Draft reply</button></div>
            <div className="space-y-4">{selected.messages.map((message) => <article key={message.id} className="rounded-xl border border-slate-100 p-4"><div className="flex flex-wrap justify-between gap-2"><p className="text-sm font-semibold text-slate-800">{message.fromAddress}</p><time className="text-xs text-slate-400">{message.receivedAt ? new Date(message.receivedAt).toLocaleString() : ""}</time></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{message.bodyText || "(No plain-text message body available.)"}</p></article>)}</div>
            {draft && <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4"><div className="flex items-center gap-2 text-sm font-semibold text-indigo-900"><Sparkles size={16}/> AI-assisted reply draft</div><p className="mt-2 rounded-lg bg-white px-3 py-2 text-xs text-slate-600"><strong>To:</strong> {[...selected.messages].reverse().find((message) => message.direction === "inbound")?.fromAddress ?? "Recipient could not be determined"}</p><label htmlFor="mail-draft-subject" className="mt-4 block text-xs font-medium text-slate-600">Subject</label><input id="mail-draft-subject" value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"/><label htmlFor="mail-draft-body" className="mt-3 block text-xs font-medium text-slate-600">Message</label><textarea id="mail-draft-body" value={draft.bodyText} onChange={(event) => setDraft({ ...draft, bodyText: event.target.value })} rows={12} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm leading-6"/><p className="mt-2 text-xs text-slate-500">AI can make mistakes. Verify every fact, recipient and attachment before sending.</p><div className="mt-3 flex flex-wrap justify-end gap-2"><button disabled={busy} onClick={() => void saveDraft()} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700">Save draft</button><button disabled={busy} onClick={() => void sendDraft()} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"><Send size={14}/> Review & send</button></div></div>}
          </div>}
        </section>
      </div>
      <p className="text-xs leading-5 text-slate-500">Privacy: mailbox data is visible only to its connected Admitos account. AI drafts are suggestions and are never sent automatically.</p>
    </div>
  );
}
