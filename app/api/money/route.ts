import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export async function GET(request: Request) {
 const identity=await getAuthenticatedIdentity(request.headers);
 if(identity.status!=="authenticated") return Response.json({error:{code:"UNAUTHENTICATED",message:"Sign in to view AdmitOS Money."}},{status:identity.status==="unavailable"?503:401});
 const db=getDatabase(); if(!db)return Response.json({error:{code:"DATABASE_UNAVAILABLE",message:"Money services are unavailable."}},{status:503});
 try {
  const [balances,transactions]=await Promise.all([
   db.execute(sql`SELECT currency,COALESCE(SUM(CASE WHEN entry_type='CREDIT' THEN amount_minor ELSE -amount_minor END),0)::text AS balance_minor FROM admitos_money_ledger WHERE user_id=${identity.user.id} GROUP BY currency`),
   db.execute(sql`SELECT id,kind,status,amount_minor::text,currency,title,reference,destination_url,created_at FROM admitos_money_transactions WHERE user_id=${identity.user.id} ORDER BY created_at DESC LIMIT 100`)
  ]);
  const entitlementReadyRows = await db.execute(sql.raw("SELECT to_regclass('application_entitlement_ledger') IS NOT NULL AS ready")) as unknown as Array<{ready:boolean}>;
  return Response.json({data:{balances,transactions,capabilities:{walletTopUp:process.env.CASHFREE_ENABLED==="true"&&Boolean(process.env.CASHFREE_CLIENT_ID?.trim()&&process.env.CASHFREE_CLIENT_SECRET?.trim()),packageCheckout:process.env.CASHFREE_ENABLED==="true"&&Boolean(process.env.CASHFREE_CLIENT_ID?.trim()&&process.env.CASHFREE_CLIENT_SECRET?.trim())&&Boolean(entitlementReadyRows[0]?.ready),supportPayments:process.env.CASHFREE_SUPPORT_ENABLED==="true"&&process.env.CASHFREE_ENABLED==="true"&&Boolean(process.env.CASHFREE_CLIENT_ID?.trim()&&process.env.CASHFREE_CLIENT_SECRET?.trim()),donations:process.env.CASHFREE_SUPPORT_ENABLED==="true",directUniversityCheckout:false,withdrawals:false}}},{headers:{"Cache-Control":"no-store"}});
 } catch(error){const detail=error instanceof Error?error.message:"";const schemaMissing=/relation "admitos_money_(ledger|transactions)" does not exist/i.test(detail);console.error("AdmitOS Money read failed",schemaMissing?"wallet schema missing":"database query failed");return Response.json({error:{code:schemaMissing?"MONEY_SCHEMA_NOT_READY":"MONEY_READ_FAILED",message:schemaMissing?"Wallet database setup is incomplete. Apply the pending Drizzle migrations, then refresh this page.":"Could not load wallet activity right now."}},{status:503,headers:{"Cache-Control":"no-store"}});}
}

export async function POST(request: Request) {
 const identity=await getAuthenticatedIdentity(request.headers);
 if(identity.status!=="authenticated")return Response.json({error:{code:"UNAUTHENTICATED",message:"Sign in to record a university payment."}},{status:identity.status==="unavailable"?503:401});
 const limited=await enforceRateLimit({policy:"mutation",request,userId:identity.user.id});
 if(!limited.allowed)return rateLimitResponse(limited);
 const db=getDatabase();if(!db)return Response.json({error:{code:"DATABASE_UNAVAILABLE",message:"Money services are unavailable."}},{status:503});
 let body:unknown;try{body=await request.json();}catch{return Response.json({error:{code:"INVALID_JSON",message:"Invalid request body."}},{status:400});}
 if(!body||typeof body!=="object"||Array.isArray(body))return Response.json({error:{code:"INVALID_INPUT",message:"Payment details are required."}},{status:400});
 const input=body as Record<string,unknown>;
 const university=typeof input.university==="string"?input.university.trim():"";
 const amount=typeof input.amount==="number"?input.amount:NaN;
 const currency=typeof input.currency==="string"?input.currency.trim().toUpperCase():"";
 const reference=typeof input.reference==="string"?input.reference.trim().slice(0,160):null;
 const applicationId=typeof input.applicationId==="string"&&input.applicationId.trim()?input.applicationId.trim():null;
 let portal:URL;try{portal=new URL(typeof input.destinationUrl==="string"?input.destinationUrl:"");}catch{return Response.json({error:{code:"INVALID_PORTAL",message:"Enter an official HTTPS university payment portal."}},{status:400});}
 if(!university||university.length>180||!Number.isFinite(amount)||amount<=0||amount>10000000||! /^[A-Z]{3}$/.test(currency)||portal.protocol!=="https:"||portal.username||portal.password||portal.hostname==="admitos.in"||portal.hostname.endsWith(".admitos.in"))return Response.json({error:{code:"INVALID_INPUT",message:"Check the university, amount, currency and external HTTPS portal URL."}},{status:400});
 if(applicationId){const owned=await db.execute(sql`SELECT a.id FROM applications a INNER JOIN student_profiles p ON p.id=a.student_profile_id WHERE a.id=${applicationId} AND p.user_id=${identity.user.id} LIMIT 1`);if(!(owned as unknown as Array<{id:string}>).length)return Response.json({error:{code:"APPLICATION_NOT_FOUND",message:"Application not found in your account."}},{status:404});}
 const id=randomUUID();
 try{
  await db.execute(sql`INSERT INTO admitos_money_transactions (id,user_id,application_id,kind,status,amount_minor,currency,title,reference,destination_url,metadata) VALUES (${id},${identity.user.id},${applicationId},'UNIVERSITY_FEE','REPORTED',${Math.round(amount*100)},${currency},${"University fee — "+university},${reference},${portal.toString()},${JSON.stringify({university,studentReported:true})}::jsonb)`);
  return Response.json({data:{id,status:"REPORTED",message:"Saved as reported paid. The university or its payment provider must confirm it; AdmitOS has not verified this payment."}},{status:201,headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error("AdmitOS Money record failed",error);return Response.json({error:{code:"MONEY_WRITE_FAILED",message:"Could not save this payment record."}},{status:503});}
}