"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type PendingPost = { id: string; title: string; body: string | null; authorName: string | null; createdAt: string };
type PendingComment = { id: string; postId: string; body: string; authorName: string | null; createdAt: string; postTitle: string };

export function CommunityModeration() {
  const [posts, setPosts] = useState<PendingPost[]>([]);
  const [comments, setComments] = useState<PendingComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/community", { credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load moderation queue.");
      setPosts(data.posts || []);
      setComments(data.comments || []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load moderation queue.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function moderate(id: string, type: "post" | "comment", status: "approved" | "hidden") {
    setBusyId(id);
    setError("");
    try {
      const response = await fetch("/api/admin/community", { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, type, status }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update item.");
      if (type === "post") setPosts((current) => current.filter((post) => post.id !== id));
      else setComments((current) => current.filter((comment) => comment.id !== id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update item.");
    } finally {
      setBusyId(null);
    }
  }

  const actions = (id: string, type: "post" | "comment") => <div className="mt-4 flex gap-2">
    <button type="button" disabled={busyId === id} onClick={() => void moderate(id, type, "approved")} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve</button>
    <button type="button" disabled={busyId === id} onClick={() => void moderate(id, type, "hidden")} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50">Hide</button>
  </div>;

  return <div className="mx-auto max-w-4xl space-y-6 p-6">
    <Link href="/dashboard" className="text-sm text-slate-500 hover:underline">← Back to AdmitOS</Link>
    <header><p className="text-xs font-semibold tracking-widest text-indigo-600">ADMIN WORKSPACE</p><h1 className="mt-2 text-3xl font-semibold text-slate-900">Community moderation</h1><p className="mt-2 text-sm text-slate-600">New posts and comments stay hidden until an administrator approves them. Content is encrypted at rest.</p></header>
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {loading ? <p className="text-sm text-slate-500">Loading moderation queue…</p> : <>
      <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-slate-900">Pending posts</h2><span className="text-xs text-slate-500">{posts.length} awaiting review</span></div>
        {posts.length === 0 ? <p className="rounded-xl border border-slate-200 p-5 text-sm text-slate-500">No posts are waiting for review.</p> : posts.map((post) => <article key={post.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm text-slate-900">{post.title}</strong><span className="text-xs text-slate-500">{post.authorName || "Student"} · {new Date(post.createdAt).toLocaleString()}</span></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{post.body}</p>{actions(post.id, "post")}</article>)}
      </section>
      <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-slate-900">Pending comments</h2><span className="text-xs text-slate-500">{comments.length} awaiting review</span></div>
        {comments.length === 0 ? <p className="rounded-xl border border-slate-200 p-5 text-sm text-slate-500">No comments are waiting for review.</p> : comments.map((comment) => <article key={comment.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs text-slate-500">On: {comment.postTitle}</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{comment.body}</p><p className="mt-2 text-xs text-slate-500">{comment.authorName || "Student"} · {new Date(comment.createdAt).toLocaleString()}</p>{actions(comment.id, "comment")}</article>)}
      </section>
    </>}
  </div>;
}
