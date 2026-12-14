"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Check, Circle, Coins, MessageCircle, Plus, RefreshCw, Send, Sparkles, Target, Trash2, Trophy } from "lucide-react";
import type { ScholarshipOpportunity } from "@/types";
import styles from "@/components/hub-workspaces.module.css";

type HubKind = "life_task" | "life_goal" | "life_expense" | "community_post";
type HubItem = {
  id: string;
  kind: HubKind;
  title: string;
  body: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  authorName: string | null;
  reactionCount?: number;
  commentCount?: number;
  reactedByMe?: boolean;
};
type HubResponse = { data?: HubItem[]; error?: { message?: string } };

async function readError(response: Response) {
  const body = await response.json().catch(() => ({})) as { error?: { message?: string } };
  return body.error?.message || "Something went wrong. Please try again.";
}

function HubHeader({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <header className={styles.header}>
    <span className={styles.eyebrow}><span />{eyebrow}</span>
    <h1>{title}</h1>
    <p>{description}</p>
  </header>;
}

function useHubItems(kind: "life" | "community") {
  const [items, setItems] = useState<HubItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/student-hub?kind=${kind}`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json() as HubResponse;
      setItems(Array.isArray(body.data) ? body.data : []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load this workspace.");
    } finally {
      setLoading(false);
    }
  }, [kind]);
  useEffect(() => { void refresh(); }, [refresh]);
  return { items, setItems, loading, error, refresh };
}

async function createItem(payload: { kind: HubKind; title: string; body?: string; metadata?: Record<string, unknown> }) {
  const response = await fetch("/api/student-hub", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json() as { data: HubItem }).data;
}

export function LifeWorkspace() {
  const { items, setItems, loading, error, refresh } = useHubItems("life");
  const [task, setTask] = useState("");
  const [taskDate, setTaskDate] = useState("");
  const [taskPriority, setTaskPriority] = useState("normal");
  const [taskCategory, setTaskCategory] = useState("Personal");
  const [goal, setGoal] = useState("");
  const [goalTargetDate, setGoalTargetDate] = useState("");
  const [expense, setExpense] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] = useState("Living");
  const [currency, setCurrency] = useState("USD");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const tasks = useMemo(() => items.filter((item) => item.kind === "life_task"), [items]);
  const goals = useMemo(() => items.filter((item) => item.kind === "life_goal"), [items]);
  const expenses = useMemo(() => items.filter((item) => item.kind === "life_expense"), [items]);

  async function submit(event: FormEvent<HTMLFormElement>, kind: HubKind, title: string, body = "", metadata: Record<string, unknown> = {}) {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true); setMessage("");
    try {
      const created = await createItem({ kind, title: title.trim(), body, metadata });
      setItems((current) => [created, ...current]);
      if (kind === "life_task") { setTask(""); setTaskDate(""); setTaskPriority("normal"); setTaskCategory("Personal"); }
      if (kind === "life_goal") { setGoal(""); setGoalTargetDate(""); }
      if (kind === "life_expense") { setExpense(""); setExpenseAmount(""); setExpenseCategory("Living"); }
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not save this item.");
    } finally { setSaving(false); }
  }

  async function updateItemMetadata(item: HubItem, patch: Record<string, unknown>) {
    const metadata = { ...item.metadata, ...patch };
    const previous = items;
    setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, metadata } : entry));
    try {
      const response = await fetch("/api/student-hub", { method: "PATCH", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: item.id, metadata: patch }) });
      if (!response.ok) throw new Error(await readError(response));
    } catch (reason) {
      setItems(previous);
      setMessage(reason instanceof Error ? reason.message : "Could not update this item.");
    }
  }

  async function toggleTask(item: HubItem) {
    await updateItemMetadata(item, { completed: !Boolean(item.metadata.completed) });
  }

  async function removeItem(id: string) {
    const previous = items;
    setItems((current) => current.filter((item) => item.id !== id));
    try {
      const response = await fetch(`/api/student-hub?id=${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin" });
      if (!response.ok) throw new Error(await readError(response));
    } catch (reason) {
      setItems(previous);
      setMessage(reason instanceof Error ? reason.message : "Could not delete this item.");
    }
  }

  return <div className={styles.page}>
    <HubHeader eyebrow="YOUR PERSONAL SPACE" title="Life, organised." description="Keep everyday plans, important dates, goals and spending in one calm workspace." />
    <div className={styles.metricGrid}>
      <div className={styles.metric}><CalendarDays/><strong>{tasks.filter((item) => !item.metadata.completed).length}</strong><span>Open tasks</span></div>
      <div className={styles.metric}><Target/><strong>{goals.length}</strong><span>Personal goals</span></div>
      <div className={styles.metric}><Coins/><strong>{expenses.length}</strong><span>Tracked expenses</span></div>
    </div>
    {message && <p className={styles.notice} role="alert">{message}</p>}
    <div className={styles.columns}>
      <section className={styles.panel}>
        <div className={styles.panelTitle}><div><span className={styles.panelEyebrow}>PLAN YOUR DAY</span><h2>Tasks & calendar</h2></div><CalendarDays/></div>
        <form className={styles.inlineForm} onSubmit={(event) => void submit(event, "life_task", task, "", { dueDate: taskDate || null, completed: false, priority: taskPriority, category: taskCategory })}>
          <input value={task} onChange={(event) => setTask(event.target.value)} placeholder="Add a task or reminder" maxLength={120} required />
          <input aria-label="Due date" type="date" value={taskDate} onChange={(event) => setTaskDate(event.target.value)} />
          <select aria-label="Task priority" value={taskPriority} onChange={(event) => setTaskPriority(event.target.value)}><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select>
          <select aria-label="Task category" value={taskCategory} onChange={(event) => setTaskCategory(event.target.value)}><option>Personal</option><option>Study</option><option>Applications</option><option>Finance</option><option>Wellbeing</option></select>
          <button disabled={saving || !task.trim()} aria-label="Add task"><Plus size={17}/></button>
        </form>
        {loading ? <p className={styles.muted}>Loading your tasks…</p> : tasks.length === 0 ? <div className={styles.empty}><Circle/><strong>Your day is open.</strong><span>Add a task or deadline to get started.</span></div> :
          <ul className={styles.itemList}>{tasks.map((item) => <li key={item.id}>
            <button className={styles.checkButton} onClick={() => void toggleTask(item)} aria-label={Boolean(item.metadata.completed) ? "Mark task incomplete" : "Complete task"}>{Boolean(item.metadata.completed) ? <Check/> : <Circle/>}</button>
            <span className={Boolean(item.metadata.completed) ? styles.done : ""}><strong>{item.title}</strong>{typeof item.metadata.dueDate === "string" && <small>Due {item.metadata.dueDate}</small>}{(typeof item.metadata.priority === "string" || typeof item.metadata.category === "string") && <small className={styles.taskMeta}>{String(item.metadata.priority || "normal").toUpperCase()} · {String(item.metadata.category || "Personal")}</small>}</span>
            <button className={styles.deleteButton} onClick={() => void removeItem(item.id)} aria-label="Delete task"><Trash2/></button>
          </li>)}</ul>}
      </section>
      <section className={styles.panel}>
        <div className={styles.panelTitle}><div><span className={styles.panelEyebrow}>KEEP MOVING FORWARD</span><h2>Personal goals</h2></div><Target/></div>
        <form className={styles.inlineForm} onSubmit={(event) => void submit(event, "life_goal", goal, "", { progress: 0, targetDate: goalTargetDate || null })}>
          <input value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="Add a goal" maxLength={120} required />
          <input aria-label="Goal target date" type="date" value={goalTargetDate} onChange={(event) => setGoalTargetDate(event.target.value)} />
          <button disabled={saving || !goal.trim()} aria-label="Add goal"><Plus size={17}/></button>
        </form>
        {goals.length === 0 ? <div className={styles.empty}><Target/><strong>Make space for a goal.</strong><span>Keep a personal milestone visible here.</span></div> :
          <ul className={styles.itemList}>{goals.map((item) => <li key={item.id}><span className={styles.goalIcon}><Target/></span><span><strong>{item.title}</strong><small>{Number(item.metadata.progress || 0)}% complete{typeof item.metadata.targetDate === "string" ? ` · Target ${item.metadata.targetDate}` : ""}</small><span className={styles.progressTrack}><span style={{ width: `${Math.min(100, Math.max(0, Number(item.metadata.progress || 0)))}%` }} /></span><span className={styles.progressActions}><button type="button" onClick={() => void updateItemMetadata(item, { progress: Math.max(0, Number(item.metadata.progress || 0) - 10) })}>−10%</button><button type="button" onClick={() => void updateItemMetadata(item, { progress: Math.min(100, Number(item.metadata.progress || 0) + 10) })}>+10%</button></span></span><button className={styles.deleteButton} onClick={() => void removeItem(item.id)} aria-label="Delete goal"><Trash2/></button></li>)}</ul>}
      </section>
      <section className={styles.panel}>
        <div className={styles.panelTitle}><div><span className={styles.panelEyebrow}>MONEY SNAPSHOT</span><h2>Budget & expenses</h2></div><Coins/></div>
        <form className={styles.inlineForm} onSubmit={(event) => void submit(event, "life_expense", expense, "", { amount: Number(expenseAmount), currency, category: expenseCategory, spentAt: new Date().toISOString().slice(0, 10) })}>
          <input value={expense} onChange={(event) => setExpense(event.target.value)} placeholder="Expense name" maxLength={120} required />
          <input value={expenseAmount} onChange={(event) => setExpenseAmount(event.target.value)} type="number" min="0.01" step="0.01" placeholder="Amount" required />
          <select aria-label="Currency" value={currency} onChange={(event) => setCurrency(event.target.value)}><option>USD</option><option>INR</option><option>GBP</option><option>EUR</option><option>CAD</option><option>AUD</option></select>
          <select aria-label="Expense category" value={expenseCategory} onChange={(event) => setExpenseCategory(event.target.value)}><option>Living</option><option>Education</option><option>Travel</option><option>Food</option><option>Health</option><option>Other</option></select>
          <button disabled={saving || !expense.trim() || !expenseAmount} aria-label="Add expense"><Plus size={17}/></button>
        </form>
        {expenses.length === 0 ? <div className={styles.empty}><Coins/><strong>No expenses tracked yet.</strong><span>Add an expense to start your personal snapshot.</span></div> :
          <ul className={styles.itemList}>{expenses.map((item) => <li key={item.id}><span className={styles.goalIcon}><Coins/></span><span><strong>{item.title}</strong><small>{Number(item.metadata.amount).toLocaleString()} {String(item.metadata.currency || "USD")} · {String(item.metadata.category || "Other")} · {String(item.metadata.spentAt || new Date(item.createdAt).toLocaleDateString())}</small></span><button className={styles.deleteButton} onClick={() => void removeItem(item.id)} aria-label="Delete expense"><Trash2/></button></li>)}</ul>}
      </section>
    </div>
    <p className={styles.privacyNote}>Your Life entries are private to your account and stored securely in your AdmitOS workspace.</p>
  </div>;
}

export function CommunityWorkspace() {
  const { items, setItems, loading, error, refresh } = useHubItems("community");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [feedSearch, setFeedSearch] = useState("");
  const [expandedPost, setExpandedPost] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, Array<{ id: string; body: string; authorName: string | null; createdAt: string }>>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [interactionError, setInteractionError] = useState("");
  const visibleItems = useMemo(() => items.filter((item) => `${item.title} ${item.body || ""} ${item.authorName || ""}`.toLowerCase().includes(feedSearch.toLowerCase())), [items, feedSearch]);
  async function loadComments(postId: string) {
    setExpandedPost((current) => current === postId ? null : postId);
    if (comments[postId]) return;
    try {
      const response = await fetch(`/api/student-hub/interactions?postId=${encodeURIComponent(postId)}`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error(await readError(response));
      const result = await response.json() as { data?: Array<{ id: string; body: string; authorName: string | null; createdAt: string }> };
      setComments((current) => ({ ...current, [postId]: result.data || [] }));
    } catch (reason) { setInteractionError(reason instanceof Error ? reason.message : "Could not load comments."); }
  }
  async function reactToPost(item: HubItem) {
    try {
      const response = await fetch("/api/student-hub/interactions", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "reaction", postId: item.id }) });
      if (!response.ok) throw new Error(await readError(response));
      const result = await response.json() as { data: { reacted: boolean; reactionCount: number } };
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, reactedByMe: result.data.reacted, reactionCount: result.data.reactionCount } : entry));
    } catch (reason) { setInteractionError(reason instanceof Error ? reason.message : "Could not update reaction."); }
  }
  async function addComment(postId: string) {
    const body = (commentDrafts[postId] || "").trim();
    if (!body) return;
    try {
      const response = await fetch("/api/student-hub/interactions", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "comment", postId, body }) });
      if (!response.ok) throw new Error(await readError(response));
      const result = await response.json() as { data: { id: string; body: string; authorName: string | null; createdAt: string } };
      setComments((current) => ({ ...current, [postId]: [...(current[postId] || []), result.data] }));
      setCommentDrafts((current) => ({ ...current, [postId]: "" }));
      setItems((current) => current.map((entry) => entry.id === postId ? { ...entry, commentCount: Number(entry.commentCount || 0) + 1 } : entry));
    } catch (reason) { setInteractionError(reason instanceof Error ? reason.message : "Could not add comment."); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || body.trim().length < 10 || saving) return;
    setSaving(true); setMessage("");
    try {
      const created = await createItem({ kind: "community_post", title: title.trim(), body: body.trim() });
      setItems((current) => [created, ...current]); setTitle(""); setBody("");
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "Could not publish your post."); }
    finally { setSaving(false); }
  }
  return <div className={styles.page}>
    <HubHeader eyebrow="STUDENTS, TOGETHER" title="Find your people." description="Share questions, exchange ideas and connect with students navigating their own journeys." />
    <div className={styles.communityLayout}>
      <section className={styles.panel}>
        <div className={styles.panelTitle}><div><span className={styles.panelEyebrow}>START A CONVERSATION</span><h2>Share with the community</h2></div><MessageCircle/></div>
        <form className={styles.postForm} onSubmit={submit}>
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give your post a title" maxLength={120} required />
          <textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Ask a question, share a useful resource, or tell students what you have learned…" rows={4} maxLength={2500} required />
          {message && <p className={styles.notice} role="alert">{message}</p>}
          <div className={styles.formFooter}><span>{body.length}/2500 characters · Be respectful and don't share private information.</span><button className={styles.primaryButton} disabled={saving || !title.trim() || body.trim().length < 10}>{saving ? "Posting…" : "Publish post"} <Send size={15}/></button></div>
        </form>
      </section>
      <section className={styles.feed}>
        <div className={styles.panelTitle}><div><span className={styles.panelEyebrow}>GLOBAL STUDENT NETWORK</span><h2>Community conversations</h2></div><UsersIcon/></div>
        <input className={styles.feedSearch} aria-label="Search community posts" value={feedSearch} onChange={(event) => setFeedSearch(event.target.value)} placeholder="Search conversations, topics or students…" />
        {interactionError && <p className={styles.notice} role="alert">{interactionError}</p>}
        {loading ? <p className={styles.muted}>Loading conversations…</p> : error ? <div className={styles.empty}><strong>Community unavailable</strong><span>{error}</span><button className={styles.secondaryButton} onClick={() => void refresh()}><RefreshCw size={14}/> Try again</button></div> : items.length === 0 ? <div className={styles.empty}><MessageCircle/><strong>Start the first conversation.</strong><span>Ask a question or share something that could help another student.</span></div> :
          visibleItems.map((item) => <article className={styles.post} key={item.id}><div className={styles.avatar}>{(item.authorName || "S").trim().charAt(0).toUpperCase()}</div><div><div className={styles.postMeta}><strong>{item.authorName || "AdmitOS student"}</strong><span>{new Date(item.createdAt).toLocaleDateString()}</span></div><h3>{item.title}</h3><p>{item.body}</p><div className={styles.postActions}><button type="button" aria-pressed={Boolean(item.reactedByMe)} onClick={() => void reactToPost(item)}>{Boolean(item.reactedByMe) ? "♥ Liked" : "♡ Like"} · {Number(item.reactionCount || 0)}</button><button type="button" onClick={() => void loadComments(item.id)}>Comments · {Number(item.commentCount || 0)}</button></div>{expandedPost === item.id && <div className={styles.commentPanel}>{(comments[item.id] || []).map((comment) => <div className={styles.comment} key={comment.id}><strong>{comment.authorName || "Student"}</strong><p>{comment.body}</p><small>{new Date(comment.createdAt).toLocaleString()}</small></div>)}{comments[item.id]?.length === 0 && <p className={styles.muted}>No comments yet. Start the conversation.</p>}<form className={styles.commentForm} onSubmit={(event) => { event.preventDefault(); void addComment(item.id); }}><input aria-label="Write a comment" value={commentDrafts[item.id] || ""} onChange={(event) => setCommentDrafts((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Write a thoughtful comment…" maxLength={1000} required/><button type="submit" disabled={!(commentDrafts[item.id] || "").trim()}>Reply</button></form></div>}</div></article>)}
      </section>
    </div>
    <p className={styles.privacyNote}>Community posts are visible to signed-in AdmitOS students. Never publish passwords, contact details, or sensitive documents.</p>
  </div>;
}

function UsersIcon() { return <MessageCircle aria-hidden="true" />; }

export function OpportunityWorkspace({ opportunities }: { opportunities: ScholarshipOpportunity[] }) {
  const scholarships = opportunities.filter((item) => !item.isMock);
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("all");
  const [deadlineFilter, setDeadlineFilter] = useState("upcoming");
  const regions = useMemo(() => Array.from(new Set(scholarships.flatMap((item) => item.eligibleRegions))).sort(), [scholarships]);
  const filteredScholarships = useMemo(() => scholarships.filter((item) => {
    const haystack = [item.name, item.provider, item.summary, item.award, ...item.focusAreas, ...item.degreeLevels].join(" ").toLowerCase();
    const matchesSearch = haystack.includes(search.trim().toLowerCase());
    const matchesRegion = region === "all" || item.eligibleRegions.includes(region);
    const deadline = item.deadline ? new Date(item.deadline).getTime() : Number.NaN;
    const matchesDeadline = deadlineFilter === "all" || (Number.isFinite(deadline) && deadline >= Date.now());
    return matchesSearch && matchesRegion && matchesDeadline;
  }).sort((a, b) => {
    const aDate = a.deadline ? new Date(a.deadline).getTime() : Number.POSITIVE_INFINITY;
    const bDate = b.deadline ? new Date(b.deadline).getTime() : Number.POSITIVE_INFINITY;
    return aDate - bDate;
  }), [scholarships, search, region, deadlineFilter]);
  const upcoming = filteredScholarships.slice(0, 12);
  return <div className={styles.page}>
    <HubHeader eyebrow="YOUR NEXT POSSIBILITY" title="Opportunities, within reach." description="Discover funding and find your next step through scholarships, internships, research and competitions." />
    <div className={styles.opportunityHero}>
      <div><span className={styles.panelEyebrow}>ADMITOS INTELLIGENCE</span><h2>Find opportunities that fit your journey.</h2><p>Use your academic profile, interests and target destinations to explore relevant opportunities. Always verify eligibility and deadlines with the official provider.</p><Link className={styles.primaryButton} href="/ai-advisor">Explore with Intelligence <ArrowRight size={15}/></Link></div>
      <Sparkles/>
    </div>
    <div className={styles.opportunityCategories}>
      <Link href="/scholarships"><AwardIcon/><strong>Scholarships</strong><span>Funding and financial support</span><small>Explore listed opportunities <ArrowRight size={13}/></small></Link>
      <Link href="/ai-advisor"><Trophy/><strong>Internships & competitions</strong><span>Find experience and challenges</span><small>Ask AdmitOS Intelligence <ArrowRight size={13}/></small></Link>
      <Link href="/ai-advisor"><Target/><strong>Research & fellowships</strong><span>Explore academic opportunities</span><small>Ask AdmitOS Intelligence <ArrowRight size={13}/></small></Link>
    </div>
    <section className={styles.panel}>
      <div className={styles.panelTitle}><div><span className={styles.panelEyebrow}>FUNDING DISCOVERY</span><h2>Scholarships with upcoming deadlines</h2></div><Link href="/scholarships">View all <ArrowRight size={14}/></Link></div>
      <div className={styles.opportunityFilters}>
        <input aria-label="Search scholarships" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by scholarship, provider, subject or award…" />
        <select aria-label="Filter by eligible region" value={region} onChange={(event) => setRegion(event.target.value)}><option value="all">All regions</option>{regions.map((item) => <option key={item} value={item}>{item}</option>)}</select>
        <select aria-label="Filter by deadline" value={deadlineFilter} onChange={(event) => setDeadlineFilter(event.target.value)}><option value="upcoming">Upcoming deadlines</option><option value="all">All deadlines</option></select>
      </div>
      {upcoming.length === 0 ? <div className={styles.empty}><Trophy/><strong>No matching verified scholarships.</strong><span>Try another search or broaden the region and deadline filters.</span><Link href="/scholarships" className={styles.secondaryButton}>Open scholarships <ArrowRight size={14}/></Link></div> :
        <div className={styles.scholarshipList}>{upcoming.map((item) => <article key={item.id}><div><strong>{item.name}</strong><span>{item.provider} · {item.eligibleRegions.join(", ") || "Eligibility varies"}</span><span>{item.degreeLevels.join(" · ") || "Degree level varies"}{item.focusAreas.length ? ` · ${item.focusAreas.slice(0, 3).join(", ")}` : ""}</span></div><b>{item.award}</b><small>Deadline {item.deadline || "Not specified"}{item.lastVerifiedAt ? ` · Verified ${item.lastVerifiedAt}` : ""}{item.sourceUrl ? <> · <a href={item.sourceUrl} target="_blank" rel="noreferrer">Official source</a></> : ""}</small></article>)}</div>}
    </section>
    <p className={styles.privacyNote}>Opportunity recommendations are guidance, not guarantees. Confirm every detail with the official provider before applying.</p>
  </div>;
}

function AwardIcon() { return <Trophy aria-hidden="true" />; }
