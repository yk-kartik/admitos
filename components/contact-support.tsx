"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";

type Ticket = { id: string; category: string; subject: string; description: string; status: string; admin_response: string | null; created_at: string; updated_at: string };
const categories = [{ value: "account", label: "Account & sign-in" }, { value: "applications", label: "Applications" }, { value: "universities", label: "Universities & courses" }, { value: "payments", label: "Payments & wallet" }, { value: "technical", label: "Technical issue" }, { value: "other", label: "Other" }];
const statuses: Record<string,string> = { new: "New", in_progress: "In progress", waiting_on_user: "Waiting for your reply", resolved: "Resolved" };
const field = { width: "100%", padding: "12px 13px", border: "1px solid var(--border, #d8e1da)", borderRadius: 10, background: "var(--card, transparent)", color: "inherit", font: "inherit" } as const;
export function ContactSupport() {
 const [category,setCategory]=useState("technical"),[subject,setSubject]=useState(""),[description,setDescription]=useState("");
 const [tickets,setTickets]=useState<Ticket[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[authRequired,setAuthRequired]=useState(false);
 const refresh=useCallback(async()=>{setLoading(true);try{const r=await fetch("/api/support-tickets",{cache:"no-store"});const b=await r.json();if(r.status===401){setAuthRequired(true);setTickets([]);return}if(!r.ok)throw new Error(b.error?.message||"Could not load tickets.");setAuthRequired(false);setTickets(b.data||[])}catch(e){setError(e instanceof Error?e.message:"Could not load tickets.")}finally{setLoading(false)}},[]);
 useEffect(()=>{const timer=window.setTimeout(()=>{void refresh()},0);return()=>window.clearTimeout(timer)},[refresh]);
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError("");setNotice("");try{const r=await fetch("/api/support-tickets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({category,subject,description})});const b=await r.json();if(!r.ok)throw new Error(b.error?.message||"Could not create ticket.");setNotice("Ticket "+b.data.id+" created. You can track updates below.");setSubject("");setDescription("");await refresh()}catch(e){setError(e instanceof Error?e.message:"Could not create ticket.")}finally{setBusy(false)}}
 return <div style={{maxWidth:920,margin:"0 auto",padding:"clamp(20px,4vw,40px)",display:"grid",gap:20,color:"var(--foreground,inherit)"}}>
  <header><p style={{fontSize:11,fontWeight:750,letterSpacing:".12em",opacity:.6}}>ADMITOS / HELP CENTRE</p><h1 style={{fontSize:"clamp(28px,4vw,38px)",fontWeight:800}}>Contact AdmitOS</h1><p style={{opacity:.72}}>Need help with your account, applications, universities, or payments? Contact our team or raise a support ticket and track its status here.</p></header>
  <section style={{border:"1px solid var(--border, #ddd)",borderRadius:16,padding:20,display:"flex",justifyContent:"space-between",gap:16,flexWrap:"wrap",alignItems:"center"}}>
   <div><h2 style={{fontSize:18,fontWeight:750}}>Email support</h2><p style={{fontSize:13,opacity:.7}}>For general enquiries, you can reach the AdmitOS support team directly.</p><a href="mailto:support@admitos.in?subject=AdmitOS%20Support" style={{fontWeight:700}}>support@admitos.in</a></div>
   <a href="mailto:support@admitos.in?subject=AdmitOS%20Support" style={{padding:"11px 16px",borderRadius:10,background:"#245f43",color:"white",textDecoration:"none",fontWeight:700}}>Email AdmitOS</a>
  </section>
  <section style={{border:"1px solid var(--border, #ddd)",borderRadius:16,padding:20,display:"grid",gap:14}}>
   <div><h2 style={{fontSize:19,fontWeight:750}}>Raise a support ticket</h2><p style={{fontSize:13,opacity:.7}}>Please do not include passwords, OTPs, or payment-card details.</p></div>
   {authRequired?<div style={{border:"1px solid var(--border, #ddd)",borderRadius:12,padding:14}}><p style={{fontSize:13}}>Sign in to AdmitOS to raise a ticket and track replies. You can still email us without signing in.</p><Link href="/sign-in?returnTo=%2Fcontact-us" style={{display:"inline-block",marginTop:8,fontWeight:700}}>Sign in to raise a ticket →</Link></div>:<form onSubmit={submit} style={{display:"grid",gap:12}}>
    <label style={{fontSize:13,fontWeight:650}}>Issue category<select value={category} onChange={e=>setCategory(e.target.value)} style={field}>{categories.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select></label>
    <label style={{fontSize:13,fontWeight:650}}>Subject<input required minLength={5} maxLength={140} value={subject} onChange={e=>setSubject(e.target.value)} style={field} placeholder="Briefly describe the issue"/></label>
    <label style={{fontSize:13,fontWeight:650}}>Description<textarea required minLength={20} maxLength={5000} rows={5} value={description} onChange={e=>setDescription(e.target.value)} style={field} placeholder="What happened? Include the page and steps to reproduce it."/></label>
    <button disabled={busy} type="submit" style={{justifySelf:"start",border:0,borderRadius:10,padding:"12px 18px",background:"#245f43",color:"white",fontWeight:750,opacity:busy ? 0.65 : 1}}>{busy?"Submitting…":"Submit ticket"}</button>
   </form>}
   {notice&&<p role="status" style={{fontSize:13,color:"#23744b"}}>{notice}</p>}{error&&<p role="alert" style={{fontSize:13,color:"#b42318"}}>{error}</p>}
  </section>
  <section style={{border:"1px solid var(--border, #ddd)",borderRadius:16,padding:20,display:"grid",gap:12}}>
   <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center"}}><div><h2 style={{fontSize:19,fontWeight:750}}>Your support tickets</h2><p style={{fontSize:13,opacity:.7}}>Track status and read replies from the AdmitOS team.</p></div><button onClick={()=>void refresh()} disabled={loading} style={{border:"1px solid var(--border, #ddd)",borderRadius:9,padding:"8px 12px",background:"transparent",color:"inherit"}}>Refresh</button></div>
   {loading?<p style={{opacity:.7}}>Loading tickets…</p>:tickets.length===0?<p style={{opacity:.7}}>You have not raised a ticket yet.</p>:tickets.map(t=><article key={t.id} style={{borderTop:"1px solid var(--border, #ddd)",paddingTop:13,display:"grid",gap:6}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><strong>{t.subject}</strong><span style={{fontSize:12,fontWeight:700}}>{statuses[t.status]||t.status}</span></div>
    <small style={{opacity:.65}}>{t.id} · {categories.find(c=>c.value===t.category)?.label||t.category} · {new Date(t.created_at).toLocaleString()}</small>
    <p style={{fontSize:13,whiteSpace:"pre-wrap",opacity:.85}}>{t.description}</p>
    {t.admin_response&&<div style={{background:"var(--surface, rgba(120,120,120,.08))",borderRadius:10,padding:12}}><strong style={{fontSize:12}}>AdmitOS response</strong><p style={{fontSize:13,whiteSpace:"pre-wrap",marginTop:5}}>{t.admin_response}</p></div>}
   </article>)}
  </section>
  <p style={{fontSize:12,opacity:.65}}>Back to <Link href="/dashboard" style={{textDecoration:"underline"}}>your workspace</Link> · <Link href="/money" style={{textDecoration:"underline"}}>Wallet & payments</Link></p>
 </div>;
}
