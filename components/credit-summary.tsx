"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type CreditEvent = { id: string; entryType: "CREDIT" | "DEBIT"; amount: number; description: string; createdAt: string };
type CreditData = { balance: number; spent: number; history: CreditEvent[] };

export function CreditSummary() {
  const [credits, setCredits] = useState<CreditData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () => {
      fetch("/api/workspace/credits", { credentials: "same-origin", cache: "no-store" })
        .then(async (response) => {
          const body = await response.json();
          if (!response.ok || !body.data) throw new Error("Credits unavailable");
          if (active) { setCredits(body.data); setFailed(false); }
        })
        .catch(() => { if (active) setFailed(true); });
    };
    load();
    window.addEventListener("workspace-credits-updated", load);
    return () => { active = false; window.removeEventListener("workspace-credits-updated", load); };
  }, []);
  const number = (value: number) => Number(value || 0).toLocaleString();
  return <section aria-label="Workspace credits and usage history" style={{display:"grid",gap:12,marginBottom:20}}>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
      <div style={{border:"1px solid var(--border, #dce5de)",borderRadius:14,padding:16,background:"var(--card, transparent)"}}>
        <span style={{fontSize:11,letterSpacing:".1em",opacity:.65,fontWeight:700}}>AVAILABLE CREDITS</span>
        <div style={{fontSize:27,fontWeight:750,marginTop:5}}>{credits?number(credits.balance):failed?"Unavailable":"—"}</div>
        <small style={{opacity:.65}}>Workspace token balance</small>
      </div>
      <div style={{border:"1px solid var(--border, #dce5de)",borderRadius:14,padding:16,background:"var(--card, transparent)"}}>
        <span style={{fontSize:11,letterSpacing:".1em",opacity:.65,fontWeight:700}}>USED CREDITS</span>
        <div style={{fontSize:27,fontWeight:750,marginTop:5}}>{credits?number(credits.spent):failed?"Unavailable":"—"}</div>
        <small style={{opacity:.65}}>Email reads, mailbox connections and sends</small>
      </div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"center",border:"1px solid var(--border, #dce5de)",borderRadius:14,padding:16}}>
        <Link href="/money" style={{fontSize:13,fontWeight:700,textDecoration:"underline",textUnderlineOffset:4}}>Manage wallet & view all history →</Link>
      </div>
    </div>
    <div style={{border:"1px solid var(--border, #dce5de)",borderRadius:14,padding:16,background:"var(--card, transparent)"}}>
      <h3 style={{fontSize:14,fontWeight:750,margin:"0 0 10px"}}>Recent credit history</h3>
      {!credits?.history.length ? <p style={{fontSize:13,opacity:.65,margin:0}}>{failed?"Credit history is unavailable.":"No Workspace credit activity yet."}</p> :
        <div style={{display:"grid",gap:8}}>
          {credits.history.slice(0,8).map((event)=><div key={event.id} style={{display:"flex",justifyContent:"space-between",gap:12,fontSize:13,borderTop:"1px solid var(--border, #dce5de)",paddingTop:8}}>
            <div><div>{event.description}</div><small style={{opacity:.6}}>{new Date(event.createdAt).toLocaleString()}</small></div>
            <strong style={{whiteSpace:"nowrap",color:event.entryType==="CREDIT"?"#16834b":"inherit"}}>{event.entryType==="CREDIT"?"+":"−"}{number(event.amount)}</strong>
          </div>)}
        </div>}
    </div>
  </section>;
}
