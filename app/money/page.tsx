"use client";
import { useCallback,useEffect,useRef,useState } from "react";
import type { FormEvent } from "react";
import { Clock3,ExternalLink,HeartHandshake,LoaderCircle,RefreshCw,Wallet } from "lucide-react";

type Tx={id:string;kind:string;status:string;amount_minor:string|number;currency:string;title:string;reference:string|null;destination_url:string|null;created_at:string};
type Data={balances:Array<{currency:string;balance_minor:string}>;transactions:Tx[];capabilities?:{walletTopUp?:boolean;packageCheckout?:boolean;supportPayments?:boolean}};
type CreditEvent={id:string;entryType:"CREDIT"|"DEBIT";amount:number;description:string;createdAt:string};
type CreditData={balance:number;spent:number;history:CreditEvent[];applications?:{submitted:number;freeAllowance:number;freeRemaining:number;purchasedAvailable:number;totalRemaining:number}};
type PublicPricing={country:{code:string;name:string;currency:string};packages:Array<{id:string;name:string;applications:number;tokens:number;price:number|null}>;fxDate:string|null;fxSource:string};
type CashfreeMode="sandbox"|"production";
type CashfreeInstance={checkout:(options:{paymentSessionId:string;redirectTarget:"_top"|"_modal"|"_self"|"_blank"})=>Promise<unknown>};
declare global { interface Window { Cashfree?:(options:{mode:CashfreeMode})=>CashfreeInstance } }
type ResumedCheckout={paymentSessionId:string;mode:CashfreeMode;orderId:string};
type PreparedCheckout=ResumedCheckout;
let cashfreeSdkPromise:Promise<void>|null=null;
const PHONE_CODES=[['India','+91'],['United States','+1'],['Canada','+1'],['United Kingdom','+44'],['Australia','+61'],['New Zealand','+64'],['UAE','+971'],['Saudi Arabia','+966'],['Singapore','+65'],['Malaysia','+60'],['Pakistan','+92'],['Bangladesh','+880'],['Nepal','+977'],['Sri Lanka','+94'],['China','+86'],['Japan','+81'],['South Korea','+82'],['Indonesia','+62'],['Thailand','+66'],['Philippines','+63'],['Vietnam','+84'],['Germany','+49'],['France','+33'],['Italy','+39'],['Spain','+34'],['Netherlands','+31'],['Switzerland','+41'],['Sweden','+46'],['Ireland','+353'],['Portugal','+351'],['South Africa','+27'],['Nigeria','+234'],['Kenya','+254'],['Egypt','+20'],['Brazil','+55'],['Mexico','+52'],['Argentina','+54'],['Russia','+7'],['Qatar','+974'],['Kuwait','+965'],['Oman','+968'],['Bahrain','+973']] as const;
function getCashfreeCheckoutError(result:unknown):string|null{
 if(!result||typeof result!=="object")return null;
 const error=(result as {error?:unknown}).error;
 if(!error)return null;
 if(typeof error==="string")return error;
 if(typeof error==="object"&&error!==null&&"message" in error&&typeof (error as {message?:unknown}).message==="string")return (error as {message:string}).message;
 return "Cashfree could not open the payment page. Please try again or contact support@admitos.in.";
}
function loadCashfreeSdk():Promise<void>{
 if(window.Cashfree)return Promise.resolve();
 if(cashfreeSdkPromise)return cashfreeSdkPromise;
 cashfreeSdkPromise=new Promise((resolve,reject)=>{
  let script=document.getElementById("cashfree-sdk") as HTMLScriptElement|null;
  const timeout=window.setTimeout(()=>reject(new Error("Cashfree Checkout took too long to load. Please check your connection and try again.")),15000);
  const finish=(error?:Error)=>{window.clearTimeout(timeout);if(error){cashfreeSdkPromise=null;reject(error)}else if(window.Cashfree){resolve()}else{cashfreeSdkPromise=null;reject(new Error("Cashfree Checkout could not initialize. Please try again."))}};
  if(!script){script=document.createElement("script");script.id="cashfree-sdk";script.src="https://sdk.cashfree.com/js/v3/cashfree.js";script.async=true;}
  if(script.dataset.loaded==="true"){finish();return;}
  script.addEventListener("load",()=>{script!.dataset.loaded="true";finish()},{once:true});
  script.addEventListener("error",()=>finish(new Error("Could not load Cashfree Checkout. Please try again.")),{once:true});
  if(!script.isConnected)document.head.appendChild(script);
 });
 return cashfreeSdkPromise;
}
const field={width:"100%",padding:"11px 12px",border:"1px solid var(--border, #d8e1da)",borderRadius:9,background:"var(--surface, transparent)",color:"inherit",font:"inherit"} as const;
const panel={border:"1px solid var(--border, #dce5de)",borderRadius:14,padding:18,background:"var(--card, transparent)"} as const;
function money(value:string|number,currency:string){const n=Number(value)/100;try{return new Intl.NumberFormat(undefined,{style:"currency",currency}).format(n)}catch{return n.toFixed(2)+" "+currency}}
export default function MoneyPage(){
 const checkoutLock=useRef(false);
 const cashfreeInstances=useRef<Partial<Record<CashfreeMode,CashfreeInstance>>>({});
 const[resumeSessions,setResumeSessions]=useState<Record<string,ResumedCheckout>>({});
 const[resumeErrors,setResumeErrors]=useState<Record<string,string>>({});
 const[preparedCheckouts,setPreparedCheckouts]=useState<Record<string,PreparedCheckout>>({});
 const[cashfreeReady,setCashfreeReady]=useState(false),[cashfreeSdkError,setCashfreeSdkError]=useState("");
 // Load and initialize both environments before any checkout button is pressed.
 // New orders are prepared in a first click; the next click calls the SDK
 // synchronously, preserving the browser's transient user activation.
 useEffect(()=>{
  let cancelled=false;
  void loadCashfreeSdk().then(()=>{
   if(!window.Cashfree)throw new Error("Cashfree Checkout did not initialize.");
   const production=window.Cashfree({mode:"production"});
   const sandbox=window.Cashfree({mode:"sandbox"});
   if(!cancelled){cashfreeInstances.current={production,sandbox};setCashfreeReady(true);setCashfreeSdkError("");}
  }).catch(error=>{if(!cancelled){setCashfreeReady(false);setCashfreeSdkError(error instanceof Error?error.message:"Cashfree Checkout could not load.");}});
  return()=>{cancelled=true;};
 },[]);
 const[data,setData]=useState<Data|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[busyAction,setBusyAction]=useState(''),[credits,setCredits]=useState<CreditData|null>(null),[pricing,setPricing]=useState<PublicPricing|null>(null);
 const[university,setUniversity]=useState(""),[amount,setAmount]=useState(""),[currency,setCurrency]=useState("INR"),[portal,setPortal]=useState(""),[reference,setReference]=useState(""),[applicationId,setApplicationId]=useState("");
 const[topUpAmount,setTopUpAmount]=useState("100"),[phone,setPhone]=useState(""),[supportAmount,setSupportAmount]=useState("50"),[supportPhone,setSupportPhone]=useState(""),[packagePhone,setPackagePhone]=useState(""),[packageCountryCode,setPackageCountryCode]=useState("+91");
 const load=useCallback(async(options?:{silent?:boolean})=>{if(!options?.silent)setLoading(true);setError("");try{const r=await fetch("/api/money",{credentials:"same-origin",cache:"no-store"});const b=await r.json();if(!r.ok||!b.data)throw new Error(b.error?.message||"Could not load money history.");setData(b.data)}catch(e){setError(e instanceof Error?e.message:"Could not load money history.")}finally{if(!options?.silent)setLoading(false)}},[]);
 useEffect(()=>{const timer=window.setTimeout(()=>{void load();fetch("/api/workspace/credits",{credentials:"same-origin",cache:"no-store"}).then(r=>r.json()).then(b=>{if(b.data)setCredits(b.data)}).catch(()=>{});fetch("/api/pricing",{credentials:"same-origin",cache:"no-store"}).then(r=>r.json()).then(b=>{if(b.data)setPricing(b.data)}).catch(()=>{})},0);return()=>window.clearTimeout(timer)},[load]);
 // Prepare each pending payment session before the user presses Continue.
 // The click handler can then invoke Cashfree synchronously, without waiting
 // for an API request or SDK script load and losing browser user activation.
 useEffect(()=>{
  let cancelled=false;
  const pending=(data?.transactions??[]).filter(tx=>tx.status==="PENDING"&&(tx.kind==="TOP_UP"||tx.kind==="TOKEN_PURCHASE"));
  for(const tx of pending){
   fetch("/api/payments/cashfree/resume",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({transactionId:tx.id}),cache:"no-store"})
    .then(async r=>{const b=await r.json();if(!r.ok||!b.data)throw new Error(b.error?.message||"Could not prepare payment.");return b.data;})
    .then(result=>{
     if(cancelled)return;
     if(result.status==="CONFIRMED"){setResumeErrors(current=>{const next={...current};delete next[tx.id];return next;});void load({silent:true});return;}
     if(result.paymentSessionId&&result.mode&&result.orderId){
      setResumeErrors(current=>{const next={...current};delete next[tx.id];return next;});
      setResumeSessions(current=>({...current,[tx.id]:{paymentSessionId:result.paymentSessionId,mode:result.mode,orderId:result.orderId}}));
      return;
     }
     setResumeErrors(current=>({...current,[tx.id]:result.message||"Cashfree has not made this payment session available yet. Refresh and check again."}));
    })
    .catch(error=>{if(!cancelled){const message=error instanceof Error?error.message:"Could not prepare payment.";setResumeErrors(current=>({...current,[tx.id]:message}));console.warn("Could not pre-load Cashfree payment session",tx.id,message);}});
  }
  return()=>{cancelled=true;};
 },[data?.transactions,load]);
 useEffect(()=>{const timer=window.setTimeout(()=>{const orderId=new URLSearchParams(window.location.search).get("cashfree_order_id");if(!orderId)return;setNotice("Checking your payment with Cashfree…");fetch("/api/payments/cashfree/verify?order_id="+encodeURIComponent(orderId),{credentials:"same-origin",cache:"no-store"}).then(async r=>{const b=await r.json();if(!r.ok)throw new Error(b.error?.message||"Payment verification is temporarily unavailable.");setNotice(b.data?.message||"Payment status checked.")}).catch(e=>setError(e instanceof Error?e.message:"Payment verification failed.")).finally(()=>{window.history.replaceState({},"","/money");void load()})},0);return()=>window.clearTimeout(timer)},[load]);
 async function retryCashfreeSdk(){
  setCashfreeSdkError("");
  try{
   await loadCashfreeSdk();
   if(!window.Cashfree)throw new Error("Cashfree Checkout did not initialize.");
   cashfreeInstances.current={production:window.Cashfree({mode:"production"}),sandbox:window.Cashfree({mode:"sandbox"})};
   setCashfreeReady(true);
  }catch(error){setCashfreeReady(false);setCashfreeSdkError(error instanceof Error?error.message:"Cashfree Checkout could not load.");}
 }
 async function verifyCashfreeOrder(orderId:string){
  const response=await fetch("/api/payments/cashfree/verify?order_id="+encodeURIComponent(orderId),{credentials:"same-origin",cache:"no-store"});
  const payload=await response.json();
  if(!response.ok||!payload.data)throw new Error(payload.error?.message||"Could not verify the Cashfree order.");
  if(payload.data.status==="CONFIRMED"){
   setNotice(payload.data.message||"Payment confirmed.");
   setPreparedCheckouts(current=>Object.fromEntries(Object.entries(current).filter(([,value])=>value.orderId!==orderId)));
   await load({silent:true});
   fetch("/api/workspace/credits",{credentials:"same-origin",cache:"no-store"}).then(r=>r.json()).then(value=>{if(value.data)setCredits(value.data)}).catch(()=>{});
  }else{
   setNotice(payload.data.message||"Cashfree has not confirmed this payment yet. No wallet credit or package benefit was added.");
  }
 }
 function launchPreparedCheckout(key:string,session:PreparedCheckout){
  if(checkoutLock.current)return;
  const cashfree=cashfreeInstances.current[session.mode];
  if(!cashfree){setError("Cashfree Checkout is not ready. Retry loading it, then continue.");return;}
  checkoutLock.current=true;setBusyAction(key);setError("");setNotice("Opening secure Cashfree checkout…");
  try{
   // Validate the backend-issued session without modifying it. The backend mode
   // selects the matching SDK instance; never infer mode from the browser.
   if(typeof session.paymentSessionId!=="string"||session.paymentSessionId.length<20||!session.orderId){
    throw new Error("Cashfree returned an incomplete checkout session. Prepare a fresh payment and try again.");
   }
   // Cashfree's documented redirect checkout uses _self for same-tab navigation.
   // Keep this call synchronous inside the user's click handler.
   const checkoutPromise=cashfree.checkout({paymentSessionId:session.paymentSessionId,redirectTarget:"_self"});
   let timeoutId: number | undefined;
   const timeoutPromise=new Promise<never>((_,reject)=>{
    timeoutId=window.setTimeout(()=>reject(new Error("Cashfree checkout did not open within 25 seconds. Check your Cashfree order status before retrying; if your bank shows a debit, do not pay again and contact support@admitos.in.")),25000);
   });
   void Promise.race([Promise.resolve(checkoutPromise),timeoutPromise]).then(async result=>{
    const checkoutError=getCashfreeCheckoutError(result);
    if(checkoutError){
     console.warn("Cashfree checkout returned an error", {orderId:session.orderId,mode:session.mode,message:checkoutError});
     try{await verifyCashfreeOrder(session.orderId);}catch{setError("Cashfree could not open checkout: "+checkoutError+". Check your bank/Cashfree status before retrying; if debited, contact support@admitos.in.");}
     return;
    }
    if(result&&typeof result==="object"&&"redirect" in result&&(result as {redirect?:unknown}).redirect){
     setNotice("Cashfree is handing off the payment flow. Complete payment in the Cashfree page; when it returns to AdmitOS, we will verify the order automatically.");
     return;
    }
    if(result&&typeof result==="object"&&"paymentDetails" in result){
     await verifyCashfreeOrder(session.orderId);
     return;
    }
    setNotice("Cashfree checkout was invoked. Complete payment there; when Cashfree returns to AdmitOS, we will verify the order automatically.");
   }).catch(error=>{
    const message=error instanceof Error?error.message:"Could not open Cashfree checkout.";
    console.error("Cashfree checkout hand-off failed", {orderId:session.orderId,mode:session.mode,message});
    setError(message+" Your payment has not been marked successful. Check Cashfree/bank status before trying again.");
   }).finally(()=>{
    if(timeoutId!==undefined)window.clearTimeout(timeoutId);
    checkoutLock.current=false;setBusyAction("");
   });
  }catch(error){
   checkoutLock.current=false;setBusyAction("");
   setError(error instanceof Error?error.message:"Could not open Cashfree checkout.");
  }
 }
 async function addMoney(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const prepared=preparedCheckouts.topup;
  if(prepared){launchPreparedCheckout("topup",prepared);return;}
  if(checkoutLock.current)return;
  checkoutLock.current=true;setBusyAction("topup-prepare");setError("");setNotice("");
  try{
   const response=await fetch("/api/payments/cashfree/create-order",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({amount:Number(topUpAmount),phone})});
   const payload=await response.json();
   if(!response.ok||!payload.data?.paymentSessionId)throw new Error(payload.error?.message||"Could not prepare checkout.");
   const session={paymentSessionId:payload.data.paymentSessionId,mode:payload.data.mode as CashfreeMode,orderId:payload.data.orderId};
   setPreparedCheckouts(current=>({...current,topup:session}));
   setNotice("Your ₹"+Number(topUpAmount).toFixed(2)+" payment is prepared. Tap Pay now to open Cashfree securely.");
  }catch(error){setError(error instanceof Error?error.message:"Could not prepare Cashfree checkout.");}
  finally{checkoutLock.current=false;setBusyAction("");}
 }
 async function purchasePackage(packageId:string){
  const key="package:"+packageId;
  const prepared=preparedCheckouts[key];
  if(prepared){launchPreparedCheckout(key,prepared);return;}
  if(checkoutLock.current)return;
  checkoutLock.current=true;setBusyAction("package-prepare:"+packageId);setError("");setNotice("");
  try{
   const response=await fetch("/api/payments/cashfree/package",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({packageId,phone:packageCountryCode+packagePhone})});
   const payload=await response.json();
   if(!response.ok||!payload.data?.paymentSessionId)throw new Error(payload.error?.message||"Could not prepare package checkout.");
   const session={paymentSessionId:payload.data.paymentSessionId,mode:payload.data.mode as CashfreeMode,orderId:payload.data.orderId};
   setPreparedCheckouts(current=>({...current,[key]:session}));
   setNotice("Package checkout prepared. Total: "+new Intl.NumberFormat(undefined,{style:"currency",currency:"INR"}).format(payload.data.inrAmount)+" INR; local reference: "+new Intl.NumberFormat(undefined,{style:"currency",currency:payload.data.localCurrency}).format(payload.data.localAmount)+". Tap Pay package to continue.");
  }catch(error){setError(error instanceof Error?error.message:"Could not prepare package checkout.");}
  finally{checkoutLock.current=false;setBusyAction("");}
 }
 function resumePayment(tx:Tx){
  const session=resumeSessions[tx.id];
  if(!session){setNotice("Payment session is still being prepared. Please wait a moment and refresh.");return;}
  launchPreparedCheckout("resume:"+tx.id,session);
 }
 async function supportAdmitOS(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const prepared=preparedCheckouts.support;
  if(prepared){launchPreparedCheckout("support",prepared);return;}
  if(checkoutLock.current)return;
  checkoutLock.current=true;setBusyAction("support-prepare");setError("");setNotice("");
  try{
   const response=await fetch("/api/payments/cashfree/support",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({amount:Number(supportAmount),phone:supportPhone})});
   const payload=await response.json();
   if(!response.ok||!payload.data?.paymentSessionId)throw new Error(payload.error?.message||"Support checkout is unavailable.");
   setPreparedCheckouts(current=>({...current,support:{paymentSessionId:payload.data.paymentSessionId,mode:payload.data.mode as CashfreeMode,orderId:payload.data.orderId}}));
   setNotice("Support payment prepared. Tap Support AdmitOS again to open Cashfree securely.");
  }catch(error){setError(error instanceof Error?error.message:"Could not prepare support checkout.");}
  finally{checkoutLock.current=false;setBusyAction("");}
 }
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError("");setNotice("");try{const r=await fetch("/api/money",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({university,amount:Number(amount),currency,destinationUrl:portal,reference,applicationId:applicationId||null})});const b=await r.json();if(!r.ok)throw new Error(b.error?.message||"Could not save record.");setNotice(b.data.message);setUniversity("");setAmount("");setPortal("");setReference("");setApplicationId("");await load()}catch(e){setError(e instanceof Error?e.message:"Could not save record.")}finally{setBusy(false)}}
 const balance=data?.balances.find(x=>x.currency==="INR")?.balance_minor??"0";
 return <div style={{maxWidth:1000,margin:"0 auto",padding:"clamp(20px,4vw,42px)",display:"grid",gap:20}}>
 <header><p style={{fontSize:11,fontWeight:750,letterSpacing:".12em",opacity:.65}}>ADMITOS / ACCOUNT</p><h1 style={{fontSize:"clamp(28px,4vw,38px)",margin:0}}>AdmitOS Wallet</h1><p style={{opacity:.7}}>Manage your INR wallet and keep university payment records together. Package prices are shown in your detected country’s currency.</p></header>
 <section id="support-admitos" style={{...panel,display:"grid",gap:10}}>
  <div><h2 style={{fontSize:18,margin:0}}>Support AdmitOS</h2><p style={{fontSize:13,opacity:.7,margin:"5px 0 0"}}>Help us keep building student tools. Support payments go to the AdmitOS merchant account and do not become wallet credits.</p></div>
  {data?.capabilities?.supportPayments?<form onSubmit={supportAdmitOS} style={{display:"flex",gap:9,flexWrap:"wrap",alignItems:"end"}}>
    <label style={{fontSize:12}}>Support amount (INR)<input required type="number" min="1" max="100000" step="0.01" value={supportAmount} onChange={e=>{setSupportAmount(e.target.value);setPreparedCheckouts(current=>{const next={...current};delete next.support;return next;})}} style={field}/></label>
    <label style={{fontSize:12}}>Mobile number<input required type="tel" inputMode="numeric" maxLength={10} value={supportPhone} onChange={e=>{setSupportPhone(e.target.value.replace(/\D/g,"").slice(0,10));setPreparedCheckouts(current=>{const next={...current};delete next.support;return next;})}} style={field} placeholder="10-digit number"/></label>
    <button disabled={Boolean(busyAction)||busy} type="submit" style={{padding:"10px 14px",border:0,borderRadius:9,background:"#276b4a",color:"#fff",fontWeight:700}}>{busyAction==="support-prepare"?"Preparing…":busyAction==="support"?"Opening…":preparedCheckouts.support?"Continue to Cashfree":"Prepare support payment"}</button>
  </form>:<p style={{fontSize:12,opacity:.7,margin:0}}>Online support checkout will appear here after Cashfree approves the voluntary-support use case. You can contact support@admitos.in meanwhile.</p>}
 </section>
 <section id="add-money" style={{...panel,display:"flex",justifyContent:"space-between",alignItems:"center",gap:18,flexWrap:"wrap"}}><div><div style={{display:"flex",gap:8,alignItems:"center",opacity:.7,fontSize:13}}><Wallet size={17}/> AdmitOS wallet balance</div><div style={{fontSize:36,fontWeight:750,marginTop:7}}>{data?money(balance,"INR"):"Unavailable"}</div><small style={{opacity:.6}}>For use inside AdmitOS only</small></div><div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{data?.capabilities?.walletTopUp?<form onSubmit={addMoney} style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"end"}}><label style={{fontSize:12}}>Amount (INR)<input required type="number" min="1" max="100000" step="0.01" value={topUpAmount} onChange={e=>{setTopUpAmount(e.target.value);setPreparedCheckouts(current=>{const next={...current};delete next.topup;return next;})}} style={field}/></label><label style={{fontSize:12}}>Mobile number<input required type="tel" inputMode="numeric" maxLength={10} value={phone} onChange={e=>{setPhone(e.target.value.replace(/\D/g,"").slice(0,10));setPreparedCheckouts(current=>{const next={...current};delete next.topup;return next;})}} style={field} placeholder="10-digit number"/></label><button disabled={Boolean(busyAction)||busy} type="submit" style={{padding:"10px 13px",border:0,borderRadius:9,background:"#276b4a",color:"#fff"}}>{busyAction==="topup-prepare"?"Preparing…":busyAction==="topup"?"Opening…":preparedCheckouts.topup?"Pay now":"Prepare payment"}</button></form>:<button disabled style={{padding:"10px 13px",border:0,borderRadius:9,background:"#276b4a",color:"#fff",opacity:.55}} title="Cashfree top-ups are currently disabled">Add money unavailable</button>}<button disabled style={{padding:"10px 13px",borderRadius:9,border:"1px solid var(--border, #ddd)",background:"transparent",color:"inherit",opacity:.55}} title="Withdrawals require approved payout onboarding"><Wallet size={14} style={{display:"inline",verticalAlign:"middle"}}/> Withdraw money</button><a href="/contact-us" style={{padding:"10px 13px",borderRadius:9,border:"1px solid var(--border, #ddd)",background:"transparent",color:"inherit",textDecoration:"none",fontSize:13}}><HeartHandshake size={14} style={{display:"inline",verticalAlign:"middle"}}/> Contact AdmitOS</a></div></section>
 <section id="withdraw" style={{...panel,display:"grid",gap:6}}><h2 style={{fontSize:17,margin:0}}>Withdraw money</h2><p style={{fontSize:13,opacity:.7,margin:0}}>Withdrawals are not enabled yet. Your current wallet balance remains available to view; no withdrawal request can be submitted.</p></section>
 <section id="purchase-tokens" style={{...panel,display:"grid",gap:12}}><div><h2 style={{fontSize:17,margin:0}}>Application packages & Workspace tokens</h2><p style={{fontSize:13,opacity:.7,margin:"4px 0 0"}}>Prices are displayed in your detected local currency ({pricing?.country.currency??"local currency"}). At checkout, the local price is converted to INR using the latest available Frankfurter rate and Cashfree charges the INR equivalent.</p></div>{pricing?.packages?.length?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10}}>{pricing.packages.map(item=><article key={item.id} style={{border:"1px solid var(--border, #dce5de)",borderRadius:11,padding:13,display:"grid",gap:7}}><strong>{item.name}</strong><div style={{fontSize:23,fontWeight:750}}>{item.price===null?"Price unavailable":new Intl.NumberFormat(undefined,{style:"currency",currency:pricing?.country.currency??"INR"}).format(item.price)}</div><div style={{fontSize:13,opacity:.75}}>{item.applications} application submissions</div><div style={{fontSize:13,opacity:.75}}>{item.tokens.toLocaleString()} Workspace tokens</div><small style={{opacity:.65}}>Local price · {pricing?.country.name??"your country"}</small><button type="button" disabled={Boolean(busyAction)||busy||item.price===null||!data?.capabilities?.packageCheckout||!/^\+[0-9]{8,15}$/.test(packageCountryCode+packagePhone)} onClick={()=>void purchasePackage(item.id)} style={{padding:"10px 12px",border:0,borderRadius:9,background:"#276b4a",color:"#fff",fontWeight:700,opacity:Boolean(busyAction)||busy||!data?.capabilities?.packageCheckout?0.65:1}}>{busyAction==="package-prepare:"+item.id?"Preparing…":busyAction==="package:"+item.id?"Opening…":preparedCheckouts["package:"+item.id]?"Pay package":"Prepare payment"}</button></article>)}</div>:<p style={{fontSize:13,opacity:.65}}>Loading current package prices…</p>}{data?.capabilities?.packageCheckout?<div style={{fontSize:12,maxWidth:420,display:"grid",gap:5}}>Mobile number for Cashfree checkout<div style={{display:"grid",gridTemplateColumns:"minmax(110px,0.7fr) minmax(160px,1.3fr)",gap:8}}><label style={{fontSize:12}}>Country code<input list="admitos-phone-codes" value={packageCountryCode} onChange={e=>{setPackageCountryCode(e.target.value.startsWith("+")?e.target.value.replace(/[^+0-9]/g,"").slice(0,5):"+"+e.target.value.replace(/\D/g,"").slice(0,4));setPreparedCheckouts({});}} style={field} placeholder="+91"/><datalist id="admitos-phone-codes">{PHONE_CODES.map(([country,code])=><option key={country} value={code} label={country}/>)}</datalist></label><label style={{fontSize:12}}>Mobile number<input required type="tel" inputMode="numeric" value={packagePhone} onChange={e=>{setPackagePhone(e.target.value.replace(/\D/g,"").slice(0,15));setPreparedCheckouts({});}} style={field} placeholder="Mobile number"/></label></div></div>:<small style={{opacity:.7}}>Package checkout will be available when Cashfree payments are enabled for this merchant account.</small>}<small style={{opacity:.7}}>On successful payment, application allowances and Workspace tokens are credited automatically. Your free account allowance is 5 submitted applications. AI Advisor questions remain free.</small></section>
 <section style={{...panel,display:"grid",gap:12}}><div><h2 style={{fontSize:19,margin:0}}>University payment record</h2><p style={{fontSize:13,opacity:.7}}>Pay on the university&apos;s official portal, then record the payment here. AdmitOS does not collect or verify the fee in this setup.</p></div>
 <form onSubmit={submit} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12}}>
 <label style={{fontSize:12}}>University name<input required maxLength={180} value={university} onChange={e=>setUniversity(e.target.value)} style={field} placeholder="University name"/></label>
 <label style={{fontSize:12}}>Application ID (optional)<input value={applicationId} onChange={e=>setApplicationId(e.target.value)} style={field} placeholder="Your application ID"/></label>
 <label style={{fontSize:12}}>Fee amount<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} style={field}/></label>
 <label style={{fontSize:12}}>Currency<select value={currency} onChange={e=>setCurrency(e.target.value)} style={field}><option value="INR">INR</option><option value="USD">USD</option><option value="GBP">GBP</option><option value="EUR">EUR</option><option value="CAD">CAD</option><option value="AUD">AUD</option></select></label>
 <label style={{fontSize:12,gridColumn:"1 / -1"}}>Official university payment portal (HTTPS)<input required type="url" value={portal} onChange={e=>setPortal(e.target.value)} style={field} placeholder="https://university.edu/payment"/></label>
 <label style={{fontSize:12,gridColumn:"1 / -1"}}>Payment reference (optional)<input value={reference} onChange={e=>setReference(e.target.value)} style={field}/></label>
 <div style={{gridColumn:"1 / -1",display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}><button disabled={busy} type="submit" style={{padding:"11px 16px",border:0,borderRadius:9,background:"#276b4a",color:"#fff",fontWeight:700}}>{busy?"Saving…":"Save payment record"}</button><small style={{opacity:.65}}>Marked as reported, not university-confirmed.</small></div></form></section>
 {cashfreeSdkError?<p role="alert" style={{fontSize:13}}>{cashfreeSdkError} <button type="button" onClick={()=>void retryCashfreeSdk()} style={{textDecoration:"underline",background:"transparent",border:0,color:"inherit"}}>Retry checkout setup</button></p>:null}{notice?<p role="status">{notice}</p>:null}{error?<p role="alert">{error}</p>:null}
 <section style={{...panel,display:"grid",gap:12}}><div><h2 style={{fontSize:19,margin:0}}>Workspace credit usage history</h2><small style={{opacity:.65}}>Credits earned and spent on email reads, mailbox connections and email sends. AI Advisor questions are free.</small></div><div style={{display:"flex",gap:18,flexWrap:"wrap",fontSize:13}}><strong>Available: {(credits?.balance??0).toLocaleString()}</strong><strong>Used: {(credits?.spent??0).toLocaleString()}</strong></div>{credits?.applications?<div style={{display:"flex",gap:18,flexWrap:"wrap",fontSize:13,borderTop:"1px solid var(--border, #ddd)",paddingTop:10}}><strong>Applications submitted: {credits.applications.submitted}</strong><strong>Free submissions remaining: {credits.applications.freeRemaining}</strong><strong>Purchased submissions remaining: {credits.applications.purchasedAvailable}</strong></div>:null}{credits?.history?.length?credits.history.map(event=><article key={event.id} style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",borderTop:"1px solid var(--border, #ddd)",paddingTop:10}}><div><strong style={{fontSize:13}}>{event.description}</strong><div style={{fontSize:11,opacity:.65}}>{new Date(event.createdAt).toLocaleString()}</div></div><strong>{event.entryType==="CREDIT"?"+":"−"}{event.amount.toLocaleString()} credits</strong></article>):<p style={{fontSize:13,opacity:.65}}>No Workspace credit activity yet.</p>}</section>
 <section style={{...panel,display:"grid",gap:12}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><div><h2 style={{fontSize:19,margin:0}}>Transaction history</h2><small style={{opacity:.65}}>Wallet activity and university payments</small></div><button type="button" onClick={()=>void load()} disabled={loading} aria-label="Refresh history" style={{padding:9,borderRadius:8,border:"1px solid var(--border, #ddd)",background:"transparent",color:"inherit"}}><RefreshCw size={15}/></button></div>
 {loading?<p><LoaderCircle size={15}/> Loading wallet activity…</p>:error&&!data?<p role="alert" style={{fontSize:13,opacity:.8}}>Wallet history is unavailable: {error}</p>:!data?.transactions.length?<p style={{opacity:.65,fontSize:13}}>No transactions yet.</p>:data.transactions.map(tx=><article key={tx.id} style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",borderTop:"1px solid var(--border, #ddd)",paddingTop:12}}><div><strong style={{fontSize:13}}>{tx.title}</strong><div style={{fontSize:11,opacity:.65}}>{tx.kind.replaceAll("_"," ")} · {new Date(tx.created_at).toLocaleString()}</div><small style={{opacity:.7}}>{tx.status==="REPORTED"?"Reported by you · Awaiting external confirmation":tx.status==="PENDING"?"Pending · payment not yet confirmed":tx.status}</small>{tx.destination_url?<div><a href={tx.destination_url} target="_blank" rel="noopener noreferrer" style={{fontSize:11}}>Open portal <ExternalLink size={11} style={{display:"inline"}}/></a></div>:null}{tx.status==="PENDING"&&(tx.kind==="TOP_UP"||tx.kind==="TOKEN_PURCHASE")?<div>{resumeErrors[tx.id]?<p role="alert" style={{fontSize:11,maxWidth:440,marginTop:8}}>{resumeErrors[tx.id]} Check your bank/Cashfree status before trying again. If no amount was debited, start a fresh payment from {tx.kind==="TOP_UP"?<a href="#add-money" style={{textDecoration:"underline"}}>Add money</a>:<a href="#purchase-tokens" style={{textDecoration:"underline"}}>Packages</a>}. If an amount was debited, do not pay again; contact support@admitos.in.</p>:<button type="button" disabled={Boolean(busyAction)||busy||!resumeSessions[tx.id]||!cashfreeReady} onClick={()=>resumePayment(tx)} style={{marginTop:8,padding:"7px 10px",border:0,borderRadius:8,background:"#276b4a",color:"#fff",fontSize:12,fontWeight:650,opacity:Boolean(busyAction)||busy||!resumeSessions[tx.id]?0.65:1}}>{busyAction==="resume:"+tx.id?"Opening checkout…":!cashfreeReady?"Preparing secure checkout…":resumeSessions[tx.id]?"Continue payment":"Preparing payment…"}</button>}</div>:null}</div><strong>{money(tx.amount_minor,tx.currency)}</strong></article>)}</section>
 <small style={{opacity:.6,lineHeight:1.5}}><Clock3 size={12} style={{display:"inline",verticalAlign:"middle"}}/> Cashfree payment confirmation is server-verified. Add money is credited in INR only. Withdrawals and purchased credits are separate services. University fees remain external.</small>
 </div>
}