"use client";

import { useEffect, useMemo, useState } from "react";

type Tier = "low" | "lower" | "upper" | "high";
type PackageId = "starter" | "basic" | "plus" | "pro";
type PricingConfig = {
  version: number; status: string; source: string; sourceUrl: string; rounding: string;
  pricingMultipliers: Record<Tier, number>;
  baseReferencePricesINR: Record<PackageId, number>;
  packages: Array<{ id: PackageId; name: string; applications: number; tokens: number; basePriceINR: number }>;
  countries: Array<{ code: string; name: string; currency: string; incomeTier: Tier; multiplier: number; referencePricesINR: Record<PackageId, number>; localPrices?: Partial<Record<PackageId,number>>; priceStatus: string }>;
};
const tiers: Array<{id:Tier;label:string}> = [
  {id:"low",label:"Low income"}, {id:"lower",label:"Lower-middle income"},
  {id:"upper",label:"Upper-middle income"}, {id:"high",label:"High income"},
];
const packageIds: PackageId[] = ["starter","basic","plus","pro"];
const empty: PricingConfig = {
  version:1,status:"DRAFT",source:"",sourceUrl:"",rounding:"",
  pricingMultipliers:{low:1,lower:1.5,upper:2,high:3},
  baseReferencePricesINR:{starter:20,basic:50,plus:90,pro:150},
  packages:[],countries:[],
};
const inputStyle: React.CSSProperties = {width:"100%",minWidth:76,padding:"8px 9px",border:"1px solid var(--border, #d8e1da)",borderRadius:8,background:"var(--surface, transparent)",color:"inherit"};
const panelStyle: React.CSSProperties = {border:"1px solid var(--border, #dce5de)",borderRadius:13,padding:15,background:"var(--card, transparent)"};
function positive(value:string, fallback:number) { const n=Number(value); return Number.isSafeInteger(n)&&n>0?n:fallback; }

export function AdminPricingEditor() {
  const [config,setConfig] = useState<PricingConfig>(empty);
  const [query,setQuery] = useState("");
  const [page,setPage] = useState(0);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [persisted,setPersisted] = useState(false);
  const [fxRates,setFxRates] = useState<Record<string,number>>({INR:1});

  useEffect(() => {
    fetch("/api/admin/pricing",{credentials:"same-origin",cache:"no-store"})
      .then(async r=>{const b=await r.json();if(!r.ok||!b.data)throw new Error(b.error?.message||"Could not load pricing.");setConfig(b.data);setPersisted(Boolean(b.persisted));})
      .catch(e=>setError(e instanceof Error?e.message:"Could not load pricing."))
      .finally(()=>setLoading(false));
  },[]);

  useEffect(() => {
    fetch("/api/currency-rates?base=INR",{cache:"no-store"})
      .then(async response => { if(!response.ok) throw new Error("FX rates unavailable"); return response.json(); })
      .then((data: {rates?:Record<string,number>}) => {
        if(!data.rates) return;
        setFxRates(data.rates);
        setConfig(current => ({...current,countries:current.countries.map(country => {
          const rate=data.rates?.[country.currency];
          if(!rate || !Number.isFinite(rate) || rate<=0) return country;
          const localPrices={...(country.localPrices||{})};
          for(const id of packageIds) if(typeof localPrices[id] !== "number" || localPrices[id] <= 0) localPrices[id]=Math.max(0.01,Math.round(current.baseReferencePricesINR[id]*country.multiplier*rate*100)/100);
          return {...country,localPrices};
        })}));
      }).catch(()=>{});
  },[]);

  useEffect(() => {
    if (Object.keys(fxRates).length <= 1 || !config.countries.length) return;
    setConfig(current => ({...current,countries:current.countries.map(country => {
      const rate=fxRates[country.currency];
      if(!rate || !Number.isFinite(rate) || rate<=0) return country;
      const localPrices={...(country.localPrices||{})};
      for(const id of packageIds) if(typeof localPrices[id] !== "number" || localPrices[id] <= 0) localPrices[id]=Math.max(0.01,Math.round(current.baseReferencePricesINR[id]*country.multiplier*rate*100)/100);
      return {...country,localPrices};
    })}));
  },[fxRates,config.countries.length]);

  const filtered = useMemo(()=>config.countries.filter(c=>
    (c.name+" "+c.code+" "+c.currency).toLowerCase().includes(query.trim().toLowerCase())
  ),[config.countries,query]);
  const pageSize=20;
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
  const visible=filtered.slice(page*pageSize,(page+1)*pageSize);

  function updateMultiplier(tier:Tier,value:string) {
    const n=Number(value);
    if(!Number.isFinite(n)||n<=0||n>10)return;
    setConfig(current=>({...current,pricingMultipliers:{...current.pricingMultipliers,[tier]:n},
      countries:current.countries.map(country=>country.incomeTier===tier
        ? {...country,multiplier:n,referencePricesINR:Object.fromEntries(packageIds.map(id=>[id,Math.round(current.baseReferencePricesINR[id]*n)])) as Record<PackageId,number>,localPrices:Object.fromEntries(packageIds.map(id=>[id,fxRates[country.currency]?Math.max(0.01,Math.round(current.baseReferencePricesINR[id]*n*fxRates[country.currency]*100)/100):(country.localPrices?.[id]??0)]).filter(([,v])=>Number(v)>0)) as Partial<Record<PackageId,number>>,priceStatus:"PROPOSED"}
        : country)}));
  }
  function updateBasePrice(id:PackageId,value:string) {
    const n=Number(value);
    if(!Number.isSafeInteger(n)||n<=0||n>100000000)return;
    setConfig(current=>({...current,baseReferencePricesINR:{...current.baseReferencePricesINR,[id]:n},
      packages:current.packages.map(p=>p.id===id?{...p,basePriceINR:n}:p),
      countries:current.countries.map(c=>({...c,referencePricesINR:{...c.referencePricesINR,[id]:Math.round(n*c.multiplier)},localPrices:{...(c.localPrices||{}),...(fxRates[c.currency]?{[id]:Math.max(0.01,Math.round(n*c.multiplier*fxRates[c.currency]*100)/100)}:{})}}))}));
  }
  function updateCountryTier(code:string,tier:Tier) {
    setConfig(current=>({...current,countries:current.countries.map(c=>c.code!==code?c:{
      ...c,incomeTier:tier,multiplier:current.pricingMultipliers[tier],
      referencePricesINR:Object.fromEntries(packageIds.map(id=>[id,Math.round(current.baseReferencePricesINR[id]*current.pricingMultipliers[tier])])) as Record<PackageId,number>,
      localPrices:Object.fromEntries(packageIds.map(id=>[id,fxRates[c.currency]?Math.max(0.01,Math.round(current.baseReferencePricesINR[id]*current.pricingMultipliers[tier]*fxRates[c.currency]*100)/100):(c.localPrices?.[id]??0)]).filter(([,v])=>Number(v)>0)) as Partial<Record<PackageId,number>>,
      priceStatus:"PROPOSED",
    })}));
  }
  function updateCountryPrice(code:string,id:PackageId,value:string) {
    const n=Number(value);
    if(!Number.isFinite(n)||n<=0||n>100000000)return;
    setConfig(current=>({...current,countries:current.countries.map(c=>c.code!==code?c:{
      ...c,localPrices:{...(c.localPrices||{}),[id]:n},priceStatus:"ADMIN_EDITED",
    })}));
  }
  function updatePackage(id:PackageId,field:"applications"|"tokens",value:string) {
    const n=Number(value);
    if(!Number.isSafeInteger(n)||n<=0||n>100000000)return;
    setConfig(current=>({...current,packages:current.packages.map(p=>p.id===id?{...p,[field]:n}:p)}));
  }
  async function save() {
    setSaving(true);setError("");setNotice("");
    try {
      const response=await fetch("/api/admin/pricing",{method:"PUT",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({config})});
      const body=await response.json();
      if(!response.ok||!body.saved)throw new Error(body.error?.message||"Could not save pricing.");
      setPersisted(true);setNotice("Pricing saved. Public pricing now uses these settings.");
    } catch(e) { setError(e instanceof Error?e.message:"Could not save pricing."); }
    finally { setSaving(false); }
  }

  return <section style={{...panelStyle,display:"grid",gap:16}} aria-label="Pricing settings">
    <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"center"}}>
      <div><h2 style={{fontSize:19,fontWeight:800,margin:0}}>Pricing management</h2><p style={{fontSize:13,opacity:.7,margin:"5px 0 0"}}>Edit package allowances, admin-only income multipliers and each country’s individual local-currency prices.</p></div>
      <button type="button" onClick={save} disabled={loading||saving||!config.countries.length} style={{border:0,borderRadius:9,padding:"10px 15px",background:"#276b4a",color:"#fff",fontWeight:750,opacity:saving ? 0.65 : 1}}>{saving?"Saving…":"Save all pricing"}</button>
    </div>
    {loading?<p style={{fontSize:13,opacity:.7}}>Loading pricing…</p>:null}
    {persisted?<p style={{fontSize:12,color:"#16834b",margin:0}}>Database-backed pricing is active.</p>:<p style={{fontSize:12,color:"#a16207",margin:0}}>Showing current defaults. Save will require database migration 0016 to be applied.</p>}
    {error?<p role="alert" style={{fontSize:13,color:"#b42318",margin:0}}>{error}</p>:null}
    {notice?<p role="status" style={{fontSize:13,color:"#16834b",margin:0}}>{notice}</p>:null}
    <div><h3 style={{fontSize:14,fontWeight:750,margin:"0 0 9px"}}>Package pricing and allowances</h3>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10}}>
        {config.packages.map(p=><div key={p.id} style={{border:"1px solid var(--border, #ddd)",borderRadius:10,padding:12,display:"grid",gap:8}}>
          <strong>{p.name}</strong>
          <label style={{fontSize:12}}>Base price (INR)<input type="number" min="1" step="1" value={p.basePriceINR} onChange={e=>updateBasePrice(p.id,e.target.value)} style={inputStyle}/></label>
          <label style={{fontSize:12}}>Applications<input type="number" min="1" step="1" value={p.applications} onChange={e=>updatePackage(p.id,"applications",e.target.value)} style={inputStyle}/></label>
          <label style={{fontSize:12}}>Workspace tokens<input type="number" min="1" step="1" value={p.tokens} onChange={e=>updatePackage(p.id,"tokens",e.target.value)} style={inputStyle}/></label>
        </div>)}
      </div>
    </div>
    <div><h3 style={{fontSize:14,fontWeight:750,margin:"0 0 9px"}}>Global income multipliers</h3>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:10}}>
        {tiers.map(t=><label key={t.id} style={{fontSize:12}}>{t.label}<div style={{display:"flex",alignItems:"center",gap:6}}><input type="number" min=".1" max="10" step=".1" value={config.pricingMultipliers[t.id]} onChange={e=>updateMultiplier(t.id,e.target.value)} style={inputStyle}/><span>×</span></div></label>)}
      </div>
      <small style={{opacity:.65}}>Changing a multiplier recalculates the countries assigned to that tier. India is fixed to Low income at 1×.</small>
    </div>
    <div style={{display:"grid",gap:10}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"end"}}>
        <div><h3 style={{fontSize:14,fontWeight:750,margin:0}}>Country-wise prices ({filtered.length})</h3><small style={{opacity:.65}}>Set Starter, Basic, Plus and Pro prices in each country’s own currency. Frankfurter rates prefill supported currencies; you can override every value.</small></div>
        <input aria-label="Search countries" placeholder="Search country or currency…" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}} style={{...inputStyle,maxWidth:260}}/>
      </div>
      <div style={{display:"grid",gap:9}}>
        {visible.map(country=><div key={country.code} style={{border:"1px solid var(--border, #ddd)",borderRadius:10,padding:11,display:"grid",gap:9}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}>
            <strong style={{fontSize:13}}>{country.name} <small style={{opacity:.6}}>({country.code} · {country.currency})</small></strong>
            <select aria-label={country.name+" income tier"} disabled={country.code==="IN"} value={country.incomeTier} onChange={e=>updateCountryTier(country.code,e.target.value as Tier)} style={{...inputStyle,width:"auto",minWidth:150}}>
              {tiers.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:7}}>
            {packageIds.map(id=><label key={id} style={{fontSize:10,opacity:.8}}>{id.toUpperCase()} {country.currency}<input aria-label={country.name+" "+id+" "+country.currency+" price"} type="number" min="0.01" step="0.01" value={country.localPrices?.[id]??""} onChange={e=>updateCountryPrice(country.code,id,e.target.value)} style={{...inputStyle,minWidth:0,padding:"7px 6px"}}/></label>)}
          </div>
          <small style={{opacity:.55}}>Admin tier {country.incomeTier} · {country.multiplier}× · {country.priceStatus}{!fxRates[country.currency]?" · FX unavailable — enter local prices manually":""}</small>
        </div>)}
        {!visible.length?<p style={{fontSize:13,opacity:.65}}>No matching country.</p>:null}
      </div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
        <button type="button" disabled={page===0} onClick={()=>setPage(p=>Math.max(0,p-1))} style={{padding:"8px 12px",border:"1px solid var(--border, #ddd)",borderRadius:8,background:"transparent",color:"inherit"}}>Previous</button>
        <small style={{opacity:.65}}>Page {page+1} of {pageCount}</small>
        <button type="button" disabled={page+1>=pageCount} onClick={()=>setPage(p=>Math.min(pageCount-1,p+1))} style={{padding:"8px 12px",border:"1px solid var(--border, #ddd)",borderRadius:8,background:"transparent",color:"inherit"}}>Next</button>
      </div>
    </div>
  </section>;
}
