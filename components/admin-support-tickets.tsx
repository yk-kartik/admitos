"use client";
import Link from "next/link";
import { useCallback,useEffect,useState } from "react";
type Ticket={id:string;user_id:string;user_email:string;category:string;subject:string;description:string;status:string;admin_response:string|null;created_at:string;updated_at:string};
const statusLabels:Record<string,string>={new:"New",in_progress:"In progress",waiting_on_user:"Waiting on user",resolved:"Resolved"};
const field={border:"1px solid var(--border, #d8dce5)",borderRadius:9,padding:"9px 11px",fontSize:13,background:"var(--card, #fff)",color:"inherit",width:"100%"} as const;
export function AdminSupportTickets(){
 const[items,setItems]=useState<Ticket[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[busy,setBusy]=useState("");
 const refresh=useCallback(async()=>{setLoading(true);setError("");try{const r=await fetch("/api/admin/support-tickets",{cache:"no-store"});const b=await r.json();if(!r.ok)throw new Error(b.error?.message||"Could not load support tickets.");setItems(b.data||[])}catch(e){setError(e instanceof Error?e.message:"Could not load support tickets.")}finally{setLoading(false)}},[]);
 useEffect(()=>{const timer=window.setTimeout(()=>{void refresh()},0);return()=>window.clearTimeout(timer)},[refresh]);
 async function save(t:Ticket,status:string,response:string){setBusy(t.id);setError("");try{const r=await fetch("/api/admin/support-tickets",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:t.id,status,adminResponse:response})});const b=await r.json();if(!r.ok)throw new Error(b.error?.message||"Could not update ticket.");setItems(old=>old.map(x=>x.id===t.id?{...x,status,admin_response:response||null}:x))}catch(e){setError(e instanceof Error?e.message:"Could not update ticket.")}finally{setBusy("")}}
 return <div style={{maxWidth:1120,margin:"0 auto",padding:"28px 20px 60px",color:"var(--foreground,inherit)"}}>
  <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"center"}}><div><p style={{fontSize:11,fontWeight:750,letterSpacing:".12em",opacity:.6}}>ADMITOS / ADMIN</p><h1 style={{fontSize:30,fontWeight:800}}>Support tickets</h1><p style={{opacity:.7,fontSize:13}}>Review student issues and send responses visible in their Contact AdmitOS page.</p></div><div style={{display:"flex",gap:8}}><Link href="/admin" style={{border:"1px solid var(--border, #ddd)",borderRadius:9,padding:"9px 12px",textDecoration:"none"}}>Admin home</Link><button onClick={()=>void refresh()} style={{border:"1px solid var(--border, #ddd)",borderRadius:9,padding:"9px 12px",background:"transparent",color:"inherit"}}>Refresh</button></div></div>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:10,margin:"20px 0"}}>{["new","in_progress","waiting_on_user","resolved"].map(s=><div key={s} style={{border:"1px solid var(--border, #ddd)",borderRadius:12,padding:14}}><small style={{opacity:.65}}>{statusLabels[s]}</small><div style={{fontSize:25,fontWeight:800}}>{items.filter(t=>t.status===s).length}</div></div>)}</div>
  {error&&<p role="alert" style={{color:"#b42318",marginBottom:12}}>{error}</p>}
  {loading?<p>Loading tickets…</p>:items.length===0?<p style={{padding:24,border:"1px solid var(--border, #ddd)",borderRadius:12}}>No support tickets yet.</p>:<div style={{display:"grid",gap:14}}>{items.map(t=><TicketCard key={t.id} ticket={t} saving={busy===t.id} onSave={save}/>)}</div>}
 </div>
}
function TicketCard({ticket:t,saving,onSave}:{ticket:Ticket;saving:boolean;onSave:(t:Ticket,s:string,r:string)=>void}){
 const[status,setStatus]=useState(t.status),[response,setResponse]=useState(t.admin_response||"");
 return <article style={{border:"1px solid var(--border, #ddd)",borderRadius:14,padding:17,background:"var(--card, transparent)",display:"grid",gap:10}}>
  <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><div><small style={{opacity:.65}}>{t.id} · {t.category.replaceAll("_"," ")}</small><h2 style={{fontSize:18,fontWeight:750}}>{t.subject}</h2><small style={{opacity:.7}}>{t.user_email} · {new Date(t.created_at).toLocaleString()}</small></div><select aria-label={`Status for ticket ${t.id}`} value={status} onChange={e=>setStatus(e.target.value)} style={{...field,width:"auto"}}>{Object.entries(statusLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
  <p style={{whiteSpace:"pre-wrap",lineHeight:1.6,fontSize:14}}>{t.description}</p>
  <label style={{fontSize:12,fontWeight:700}}>Response to student<textarea rows={3} maxLength={5000} value={response} onChange={e=>setResponse(e.target.value)} style={{...field,display:"block",marginTop:6}} placeholder="Write a reply visible to the student"/></label>
  <button disabled={saving} onClick={()=>onSave(t,status,response)} style={{justifySelf:"start",border:0,borderRadius:9,padding:"10px 15px",background:"#245f43",color:"white",fontWeight:700}}>{saving?"Saving…":"Save status & response"}</button>
 </article>
}
