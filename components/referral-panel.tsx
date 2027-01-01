"use client";

import { useEffect, useState } from "react";

type ReferralData = { code: string; rewardPerReferral: number; tokenBalance: number; invites: { email: string; status: string; rewardTokens: number; createdAt: string; qualifiedAt: string | null }[] };

export function ReferralPanel() {
  const [data,setData]=useState<ReferralData|null>(null);
  const [email,setEmail]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [copied,setCopied]=useState(false);

  async function refresh() {
    const response=await fetch("/api/referrals",{cache:"no-store"});
    if(response.ok){const body=await response.json() as {data:ReferralData};setData(body.data);}
  }
  useEffect(()=>{const timer=window.setTimeout(()=>{void refresh().catch(()=>setMessage("Referral details are temporarily unavailable."));},0);return()=>window.clearTimeout(timer);},[]);

  async function invite(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setMessage("");
    try {
      const response=await fetch("/api/referrals",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email})});
      const body=await response.json() as {error?:string;data?:{message:string}};
      if(!response.ok){setMessage(body.error||"Could not save referral.");return;}
      setMessage(body.data?.message||"Referral saved.");setEmail("");await refresh();
    } catch {setMessage("Referral service is temporarily unavailable.");}
    finally {setBusy(false);}
  }

  async function copyCode() {
    if(!data?.code)return;
    try {await navigator.clipboard.writeText(data.code);setCopied(true);window.setTimeout(()=>setCopied(false),1800);}
    catch {setMessage("Copy is unavailable on this device. You can select the code manually.");}
  }

  return <section className="section-card mt-6 space-y-4" aria-labelledby="referral-heading">
    <div>
      <p className="text-xs font-semibold tracking-wider text-muted-foreground">INVITE FRIENDS</p>
      <h2 id="referral-heading" className="text-xl font-semibold">Refer a friend, earn 1,000 tokens</h2>
      <p className="mt-1 text-sm text-muted-foreground">Every AdmitOS account gets a unique referral code. Add your friend’s email below. When they create a new account using that email and complete 100% of their student profile, you receive 1,000 Workspace tokens.</p>
    </div>
    {data && <div className="rounded-xl border p-3">
      <p className="text-xs text-muted-foreground">Your referral code</p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <strong className="text-lg tracking-widest">{data.code}</strong>
        <button type="button" className="rounded-lg border px-3 py-1.5 text-sm" onClick={()=>void copyCode()}>{copied?"Copied":"Copy code"}</button>
      </div>
      <p className="mt-2 text-sm">Referral token balance: <strong>{data.tokenBalance.toLocaleString()} tokens</strong></p>
    </div>}
    <form onSubmit={invite} className="flex flex-col gap-2 sm:flex-row">
      <label className="flex-1 text-sm">Friend’s email address
        <input className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2" type="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)} placeholder="friend@example.com"/>
      </label>
      <button disabled={busy} className="self-end rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50" type="submit">{busy?"Saving…":"Add friend"}</button>
    </form>
    {message&&<p className="text-sm" role="status">{message}</p>}
    <div>
      <h3 className="font-medium">Your referrals</h3>
      {!data?.invites.length?<p className="mt-1 text-sm text-muted-foreground">No friends added yet.</p>:<div className="mt-2 space-y-2">{data.invites.map((item)=> <div key={item.email} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
        <span>{item.email}</span><span className={item.status==="QUALIFIED"?"font-medium text-emerald-600":"text-muted-foreground"}>{item.status==="QUALIFIED"?"+1,000 tokens credited":"Awaiting 100% profile"}</span>
      </div>)}</div>}
    </div>
    <p className="text-xs text-muted-foreground">Rules: only new accounts qualify; each email can be referred once; self-referrals and existing accounts are not eligible. Rewards are credited once after profile completion is verified.</p>
  </section>;
}
