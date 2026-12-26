import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { ensureReferralCode } from "@/lib/referrals";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({error:"Sign in to access referrals."},{status:identity.status==="unavailable"?503:401});
  const db=getDatabase(); if(!db) return Response.json({error:"Referral service unavailable."},{status:503});
  try {
    const code=await ensureReferralCode(identity.user.id);
    const [invites,balance]=await Promise.all([
      db.execute(sql`SELECT invited_email AS email,status,reward_tokens AS "rewardTokens",created_at AS "createdAt",qualified_at AS "qualifiedAt" FROM admitos_referral_invites WHERE referrer_user_id=${identity.user.id} ORDER BY created_at DESC LIMIT 100`),
      db.execute(sql`SELECT COALESCE(SUM(CASE WHEN entry_type='CREDIT' THEN amount ELSE -amount END),0)::int AS balance FROM workspace_token_ledger WHERE user_id=${identity.user.id}`)
    ]);
    const balanceRows=balance as unknown as Array<{balance:number}>;
    return Response.json({data:{code,rewardPerReferral:1000,tokenBalance:Number(balanceRows[0]?.balance||0),invites}},{headers:{"Cache-Control":"no-store"}});
  } catch { return Response.json({error:"Could not load referral details."},{status:503}); }
}

export async function POST(request: Request) {
  const identity=await getAuthenticatedIdentity(request.headers);
  if(identity.status!=="authenticated") return Response.json({error:"Sign in to invite a friend."},{status:identity.status==="unavailable"?503:401});
  const limit=await enforceRateLimit({policy:"mutation",request,userId:identity.user.id});
  if(!limit.allowed)return rateLimitResponse(limit);
  const db=getDatabase();if(!db)return Response.json({error:"Referral service unavailable."},{status:503});
  const body=await request.json().catch(()=>null) as {email?:unknown}|null;
  const email=typeof body?.email==="string"?body.email.trim().toLowerCase():"";
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({error:"Enter a valid friend's email address."},{status:400});
  if(email===identity.user.email.trim().toLowerCase()) return Response.json({error:"You cannot refer your own email address."},{status:400});
  try {
    const daily=await db.execute(sql`SELECT count(*)::int AS count FROM admitos_referral_invites WHERE referrer_user_id=${identity.user.id} AND created_at > now() - interval '1 day'`);
    const dailyRows=daily as unknown as Array<{count:number}>;
    if(Number(dailyRows[0]?.count||0)>=10) return Response.json({error:"You can add up to 10 friends per day."},{status:429});
    const existing=await db.execute(sql`SELECT id FROM auth_user WHERE lower(email)=${email} LIMIT 1`);
    if((existing as unknown as Array<{id:string}>).length) return Response.json({error:"This email already has an AdmitOS account. Only new accounts qualify."},{status:409});
    const result=await db.execute(sql`
      INSERT INTO admitos_referral_invites (id,referrer_user_id,invited_email,status,reward_tokens)
      VALUES (${randomUUID()},${identity.user.id},${email},'PENDING',1000)
      ON CONFLICT (invited_email) DO NOTHING
      RETURNING id
    `);
    if(!(result as unknown as Array<{id:string}>).length) return Response.json({error:"This email has already been invited or referred."},{status:409});
    return Response.json({data:{email,status:"PENDING",rewardTokens:1000,message:"Referral saved. The 1,000-token reward is credited once this friend creates an account with this email and completes every profile section."}},{status:201});
  } catch { return Response.json({error:"Could not save this referral. Please try again."},{status:503}); }
}
