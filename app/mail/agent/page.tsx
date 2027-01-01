"use client";

import { FormEvent, KeyboardEvent, Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { ArrowLeft, ArrowUp, Bot, CheckCircle2, ExternalLink, LoaderCircle, Search, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { HoldToConfirmButton } from "@/components/ui/premium-interactions";

type Citation = { title: string; url: string };
type AgentMessage = { id: string; role: "user" | "assistant"; content: string; citations?: Citation[]; createdAt?: string };
type Conversation = { id: string; title: string };
type AgentUsage = { inputTokens: number; outputTokens: number; usedTokens: number; monthlyLimit: number; remainingTokens: number; requestCount: number; estimatedRequests: number; resetAt: string };

const suggestions = [
  "Find universities in Europe offering fully funded undergraduate scholarships.",
  "Research official admissions contacts for universities in the UK.",
  "Help me plan a personalised university outreach campaign.",
];

async function readApiResponse(response: Response) {
  const raw = await response.text();
  try {
    if (!raw.trim()) throw new Error(`Mugiwara returned an empty response (${response.status}). Please try again.`);
    return JSON.parse(raw);
  } catch (reason) {
    if (reason instanceof Error && reason.message.startsWith("Mugiwara returned an empty response")) throw reason;
    throw new Error(`Mugiwara returned an invalid server response (${response.status}). Please refresh and try again.`);
  }
}

function AdmitosAgentContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const task = searchParams.get("task");
  const taskStarted = useRef(false);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [input, setInput] = useState(task ?? "");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [retentionDays, setRetentionDays] = useState(90);
  const [retentionSaving, setRetentionSaving] = useState(false);
  const [usage, setUsage] = useState<AgentUsage | null>(null);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/mail/agent/chat")
      .then(async (response) => {
        const data = await readApiResponse(response);
        if (!response.ok) throw new Error(data.error ?? "Unable to load Mugiwara.");
        if (!active) return;
        if (data.conversation) {
          setConversation(data.conversation);
          setMessages(data.messages ?? []);
        } else {
          const createdResponse = await fetch("/api/mail/agent/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ createNewChat: true }),
          });
          const created = await readApiResponse(createdResponse);
          if (!createdResponse.ok) throw new Error(created.error ?? "Unable to start a new chat.");
          setConversation(created.conversation);
          setMessages([created.message]);
        }
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load chat."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const refreshUsage = useCallback(async () => {
    try {
      const response = await fetch("/api/mail/agent/chat?usage=1", { credentials: "same-origin", cache: "no-store" });
      const data = await readApiResponse(response);
      if (response.ok && data.usage) setUsage(data.usage);
    } catch {}
  }, []);

  useEffect(() => {
    if (loading || !task || taskStarted.current) return;
    taskStarted.current = true;
    const launch = async () => {
      setSending(true);
      setError("");
      const optimistic: AgentMessage = { id: "task-" + Date.now(), role: "user", content: task };
      setMessages([optimistic]);
      try {
        const response = await fetch("/api/mail/agent/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: task }),
        });
        const data = await readApiResponse(response);
        if (!response.ok) throw new Error(data.error ?? "The Agent could not start this task.");
        setConversation(data.conversation);
        setConversations((items) => [data.conversation, ...items.filter((item) => item.id !== data.conversation.id)]);
        setMessages([optimistic, data.message]);
        void refreshUsage();
        router.replace("/mail/agent");
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Unable to start the task.");
      } finally {
        setInput("");
        setSending(false);
      }
    };
    void launch();
  }, [loading, task, router, refreshUsage]);

  useEffect(() => {
    fetch("/api/mail/agent/chat?list=1").then(readApiResponse).then((data) => {
      setConversations(data.conversations ?? []);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refreshUsage(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshUsage]);

  useEffect(() => {
    fetch("/api/mail/agent/preferences", { credentials: "same-origin", cache: "no-store" })
      .then(readApiResponse)
      .then((data) => { if ([7, 30, 90, 180, 365].includes(Number(data.retentionDays))) setRetentionDays(Number(data.retentionDays)); })
      .catch(() => {});
  }, []);

  async function saveRetention(days: number) {
    setRetentionDays(days);
    setRetentionSaving(true);
    setError("");
    try {
      const response = await fetch("/api/mail/agent/preferences", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ retentionDays: days }) });
      const data = await readApiResponse(response);
      if (!response.ok) throw new Error(data.error ?? "Could not save chat retention.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save chat retention.");
    } finally { setRetentionSaving(false); }
  }

  async function deleteConversation(item: Conversation) {

    setDeletingId(item.id);
    setError("");
    try {
      const response = await fetch("/api/mail/agent/chat", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: item.id }) });
      const data = await readApiResponse(response);
      if (!response.ok) throw new Error(data.error ?? "Unable to delete this conversation.");
      setConversations((items) => items.filter((entry) => entry.id !== item.id));
      if (conversation?.id === item.id) { setConversation(null); setMessages([]); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to delete this conversation."); }
    finally { setDeletingId(null); }
  }

  async function clearHistory() {
    if (!conversations.length) return;
    setClearingHistory(true);
    setError("");
    try {
      const response = await fetch("/api/mail/agent/chat", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) });
      const data = await readApiResponse(response);
      if (!response.ok) throw new Error(data.error ?? "Unable to clear chat history.");
      setConversations([]); setConversation(null); setMessages([]); taskStarted.current = true;
      router.replace("/mail/agent");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to clear chat history."); }
    finally { setClearingHistory(false); }
  }

  async function openSavedConversation(item: Conversation) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/mail/agent/chat?conversationId=" + encodeURIComponent(item.id));
      const data = await readApiResponse(response);
      if (!response.ok) throw new Error(data.error ?? "Unable to open saved chat.");
      setConversation(data.conversation);
      setMessages(data.messages ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to open saved chat.");
    } finally {
      setLoading(false);
    }
  }

  async function createNewChat() {
    setLoading(true);
    setInput("");
    setError("");
    taskStarted.current = true;
    try {
      const response = await fetch("/api/mail/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ createNewChat: true }),
      });
      const data = await readApiResponse(response);
      if (!response.ok) throw new Error(data.error ?? "Unable to create a new chat.");
      setConversation(data.conversation);
      setMessages([data.message]);
      setConversations((items) => [data.conversation, ...items.filter((item) => item.id !== data.conversation.id)]);
      router.replace("/mail/agent");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to create a new chat.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, sending]);

  async function sendMessage(event?: FormEvent) {
    event?.preventDefault();
    const content = input.trim();
    if (!content || sending) return;
    setSending(true);
    setError("");
    setInput("");
    const optimistic: AgentMessage = { id: `local-${Date.now()}`, role: "user", content };
    setMessages((current) => [...current, optimistic]);
    try {
      const response = await fetch("/api/mail/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: content, ...(conversation ? { conversationId: conversation.id } : {}) }),
      });
      const data = await readApiResponse(response);
      if (!response.ok) throw new Error(data.error ?? "The agent couldn't process that message.");
      if (!data.conversation?.id || !data.message?.id) throw new Error("The Agent returned an incomplete response. Please try again.");
      setConversation(data.conversation);
      setConversations((items) => [data.conversation, ...items.filter((item) => item.id !== data.conversation.id)]);
      setMessages((current) => [...current.filter((item) => item.id !== optimistic.id), { ...optimistic }, data.message]);
      void refreshUsage();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The agent couldn't process that message.");
      setMessages((current) => current.filter((item) => item.id !== optimistic.id));
      setInput(content);
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/mail" className="mb-3 inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft size={15}/> Back to Admitos Mail</Link>
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-indigo-600 p-3 text-white shadow-sm"><Bot size={23}/></div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">ADMITOS AUTOMATION</p>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Mugiwara</h1>
              <p className="mt-1 text-sm text-slate-500">Tell your email assistant what you want to accomplish.</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700"><span className="h-2 w-2 rounded-full bg-emerald-500"/> Ready for instructions</div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <div><h2 className="text-sm font-semibold text-slate-800">Chat history</h2><p className="mt-1 text-[11px] text-slate-500">{conversations.length}/10 saved chats · delete one to make room</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-2 text-xs text-slate-600"><span>Keep chats</span><select aria-label="Chat retention period" value={retentionDays} disabled={retentionSaving} onChange={(event) => void saveRetention(Number(event.target.value))} className="max-w-28 bg-transparent font-semibold text-slate-800 outline-none"><option value={7}>7 days</option><option value={30}>1 month</option><option value={90}>3 months</option><option value={180}>6 months</option><option value={365}>1 year</option></select></label>
            <HoldToConfirmButton label="Hold to clear all chat history" confirmLabel="Keep holding to clear…" onConfirm={clearHistory} disabled={!conversations.length || clearingHistory} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 disabled:opacity-40">{clearingHistory ? "Clearing…" : "Clear history"}</HoldToConfirmButton>
            <button type="button" onClick={createNewChat} disabled={conversations.length >= 10 || loading} title={conversations.length >= 10 ? "Delete a conversation before creating another" : "Create a new chat"} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">+ New chat</button>
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {conversations.map((item) => <div key={item.id} className="flex max-w-64 shrink-0 items-center overflow-hidden rounded-xl border border-slate-200 bg-white">
            <button type="button" onClick={() => void openSavedConversation(item)} className={"min-w-0 flex-1 truncate px-3 py-2 text-left text-xs " + (conversation?.id === item.id ? "bg-indigo-50 text-indigo-700" : "text-slate-600")}>{item.title}</button>
            <HoldToConfirmButton onConfirm={() => deleteConversation(item)} label={"Hold to delete conversation: " + item.title} confirmLabel="Keep holding…" disabled={deletingId === item.id || clearingHistory} className="border-l border-slate-100 px-2 py-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"><Trash2 size={13}/></HoldToConfirmButton>
          </div>)}
          {conversations.length === 0 && <p className="px-2 py-2 text-xs text-slate-400">Your saved conversations will appear here.</p>}
        </div>
      </section>
      {usage && <section className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold text-slate-800">Monthly AI usage</h2><p className="mt-1 text-xs text-slate-500">{usage.usedTokens.toLocaleString()} / {usage.monthlyLimit.toLocaleString()} tokens · {usage.requestCount} requests</p></div><span className="text-xs font-semibold text-indigo-600">{Math.round((usage.usedTokens / Math.max(usage.monthlyLimit, 1)) * 100)}% used</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: Math.min(100, (usage.usedTokens / Math.max(usage.monthlyLimit, 1)) * 100) + "%" }}/></div>
        <p className="mt-2 text-[11px] text-slate-500">{usage.remainingTokens.toLocaleString()} tokens remaining · Resets {new Date(usage.resetAt).toLocaleDateString()}{usage.estimatedRequests ? " · Some usage is estimated where provider token details were unavailable." : ""}</p>
      </section>}
      <div className="grid min-h-[680px] gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="flex min-h-[680px] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600"><Sparkles size={18}/></div>
              <div><h2 className="text-sm font-semibold text-slate-900">Mugiwara</h2><p className="text-xs text-slate-500">{conversation?.title ?? "New conversation"}</p></div>
            </div>
            <span className="text-xs text-slate-400">Private conversation</span>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto bg-slate-50/60 px-4 py-6 sm:px-6">
            {loading ? (
              <div className="flex h-full min-h-64 items-center justify-center gap-2 text-sm text-slate-500"><LoaderCircle size={17} className="animate-spin"/> Loading your agent…</div>
            ) : messages.length === 0 ? (
              <div className="mx-auto flex min-h-[480px] max-w-2xl flex-col items-center justify-center text-center">
                <div className="rounded-3xl bg-indigo-100 p-5 text-indigo-700"><Bot size={34}/></div>
                <h3 className="mt-5 text-xl font-semibold text-slate-950">What should I take care of?</h3>
                <p className="mt-2 max-w-lg text-sm leading-6 text-slate-500">Describe your university outreach goal in plain language. I can help clarify the brief, research official university sources, and plan a personalised campaign using your saved Admitos profile.</p>
                <div className="mt-6 grid w-full gap-2 text-left sm:grid-cols-1">
                  {suggestions.map((suggestion) => <button key={suggestion} onClick={() => setInput(suggestion)} className="rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50/50">{suggestion}</button>)}
                </div>
              </div>
            ) : messages.map((item) => (
              <div key={item.id} className={`flex ${item.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[92%] rounded-2xl px-4 py-3 sm:max-w-[82%] ${item.role === "user" ? "rounded-br-md bg-indigo-600 text-white" : "rounded-bl-md border border-slate-200 bg-white text-slate-800 shadow-sm"}`}>
                  {item.role === "assistant" && <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-indigo-700"><Bot size={14}/> Mugiwara</div>}
                  <p className="whitespace-pre-wrap text-sm leading-6">{item.content}</p>
                  {!!item.citations?.length && <div className="mt-3 border-t border-slate-100 pt-3"><p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Sources</p><div className="space-y-1">{item.citations.map((citation) => <a key={citation.url} href={citation.url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-xs text-indigo-600 hover:underline"><ExternalLink size={12}/><span className="truncate">{citation.title}</span></a>)}</div></div>}
                </div>
              </div>
            ))}
            {sending && <div className="flex justify-start"><div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500"><LoaderCircle size={15} className="animate-spin"/> Researching and preparing a response…</div></div>}
            <div ref={endRef}/>
          </div>

          {error && <div role="alert" className="border-t border-rose-100 bg-rose-50 px-5 py-3 text-sm text-rose-700">{error}</div>}
          <form onSubmit={sendMessage} className="border-t border-slate-100 bg-white p-4 sm:p-5">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm focus-within:border-indigo-300 focus-within:ring-4 focus-within:ring-indigo-50">
              <textarea aria-label="Message to AdmitOS Agent" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={onKeyDown} rows={3} maxLength={6000} placeholder="e.g. Find 500 universities in Europe offering full undergraduate scholarships and contact their international admissions offices…" className="w-full resize-none rounded-2xl bg-transparent px-4 py-3 text-sm leading-6 text-slate-800 outline-none placeholder:text-slate-400" />
              <div className="flex items-center justify-between px-3 pb-3">
                <span className="text-[11px] text-slate-400">Enter to send · Shift + Enter for a new line</span>
                <button type="submit" disabled={!input.trim() || sending} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"><span>Send</span><ArrowUp size={16}/></button>
              </div>
            </div>
          </form>
        </section>

        <aside className="space-y-4">
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2"><Search size={17} className="text-indigo-600"/><h2 className="text-sm font-semibold text-slate-900">Research standards</h2></div>
            <ul className="mt-4 space-y-3 text-sm text-slate-600">
              <li className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600"/> Official university websites are prioritised.</li>
              <li className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600"/> Contact details need a source URL before being marked verified.</li>
              <li className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600"/> Saved profile details are used without inventing credentials.</li>
            </ul>
          </section>
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2"><ShieldCheck size={17} className="text-emerald-600"/><h2 className="text-sm font-semibold text-slate-900">Sending safeguards</h2></div>
            <p className="mt-3 text-sm leading-6 text-slate-500">The agent will ask whether you want a preview or direct sending. Sending automation will honour connected-provider quotas, suppress opt-outs, and avoid duplicate recipients.</p>
            <p className="mt-3 text-xs text-slate-400">This chat currently researches and plans; campaign sending controls are being connected in the next implementation stage.</p>
          </section>
          <section className="rounded-3xl border border-indigo-100 bg-indigo-50/60 p-5">
            <div className="flex items-center gap-2 text-indigo-700"><Sparkles size={17}/><h2 className="text-sm font-semibold">Your workflow</h2></div>
            <ol className="mt-4 space-y-3 text-sm text-indigo-950/75">
              <li><span className="mr-2 font-semibold text-indigo-700">01</span> Describe your campaign</li>
              <li><span className="mr-2 font-semibold text-indigo-700">02</span> Clarify missing details</li>
              <li><span className="mr-2 font-semibold text-indigo-700">03</span> Research and verify contacts</li>
              <li><span className="mr-2 font-semibold text-indigo-700">04</span> Choose preview or direct send</li>
              <li><span className="mr-2 font-semibold text-indigo-700">05</span> Monitor and manage replies</li>
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}

export default function AdmitosAgentPage() {
  return (
    <Suspense fallback={<div className="mx-auto flex min-h-[60vh] items-center justify-center text-sm text-slate-500">Loading Mugiwara…</div>}>
      <AdmitosAgentContent />
    </Suspense>
  );
}
