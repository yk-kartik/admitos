"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Usage = { usedTokens: number; monthlyLimit: number; remainingTokens: number; requestCount: number };

export function CreditSummary() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/mail/agent/chat?usage=1", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok || !body.usage) throw new Error("Usage unavailable");
        setUsage(body.usage);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  const number = (value: number) => Number(value || 0).toLocaleString();
  return <section aria-label="Available and used AI credits" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginBottom:20}}>
    <div style={{border:"1px solid var(--border, #dce5de)",borderRadius:14,padding:16,background:"var(--card, transparent)"}}>
      <span style={{fontSize:11,letterSpacing:".1em",opacity:.65,fontWeight:700}}>AVAILABLE CREDITS</span>
      <div style={{fontSize:27,fontWeight:750,marginTop:5}}>{usage?number(usage.remainingTokens):failed?"Unavailable":"—"}</div>
      <small style={{opacity:.65}}>Remaining monthly AI tokens</small>
    </div>
    <div style={{border:"1px solid var(--border, #dce5de)",borderRadius:14,padding:16,background:"var(--card, transparent)"}}>
      <span style={{fontSize:11,letterSpacing:".1em",opacity:.65,fontWeight:700}}>USED CREDITS</span>
      <div style={{fontSize:27,fontWeight:750,marginTop:5}}>{usage?number(usage.usedTokens):failed?"Unavailable":"—"}</div>
      <small style={{opacity:.65}}>{usage?number(usage.requestCount)+" successful AI requests":"AI usage this month"}</small>
    </div>
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",border:"1px solid var(--border, #dce5de)",borderRadius:14,padding:16}}>
      <Link href="/money" style={{fontSize:13,fontWeight:700,textDecoration:"underline",textUnderlineOffset:4}}>Manage wallet & view usage history →</Link>
    </div>
  </section>;
}
