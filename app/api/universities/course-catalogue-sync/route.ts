import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Entry={slug:string;name:string;level:"undergraduate"|"postgraduate";url:string};
const entries:Entry[]=[
{slug:"university-of-cambridge",name:"University of Cambridge",level:"undergraduate",url:"https://www.undergraduate.study.cam.ac.uk/courses"},
{slug:"university-of-cambridge",name:"University of Cambridge",level:"postgraduate",url:"https://www.postgraduate.study.cam.ac.uk/courses"},
{slug:"king-s-college-london",name:"King's College London",level:"undergraduate",url:"https://www.kcl.ac.uk/study/undergraduate/courses"},
{slug:"king-s-college-london",name:"King's College London",level:"postgraduate",url:"https://www.kcl.ac.uk/study/postgraduate-taught/courses"},
{slug:"imperial-college-london",name:"Imperial College London",level:"undergraduate",url:"https://www.imperial.ac.uk/study/courses/?courseType=Undergraduate&keywords="},
{slug:"imperial-college-london",name:"Imperial College London",level:"postgraduate",url:"https://www.imperial.ac.uk/study/courses/?courseType=Postgraduate&keywords="},
{slug:"university-college-london",name:"University College London",level:"undergraduate",url:"https://www.ucl.ac.uk/prospective-students/undergraduate/degrees"},
{slug:"university-college-london",name:"University College London",level:"postgraduate",url:"https://www.ucl.ac.uk/prospective-students/graduate/taught-degrees"},
{slug:"university-of-edinburgh",name:"University of Edinburgh",level:"undergraduate",url:"https://study.ed.ac.uk/programmes/undergraduate-a-z"},
{slug:"university-of-edinburgh",name:"University of Edinburgh",level:"postgraduate",url:"https://study.ed.ac.uk/programmes/postgraduate-taught-a-z"},
{slug:"university-of-oxford",name:"University of Oxford",level:"undergraduate",url:"https://www.ox.ac.uk/admissions/undergraduate/courses/undergraduate-course-listing-a-z"},
{slug:"university-of-oxford",name:"University of Oxford",level:"postgraduate",url:"https://www.ox.ac.uk/admissions/graduate/courses"},
{slug:"the-university-of-manchester",name:"University of Manchester",level:"undergraduate",url:"https://www.manchester.ac.uk/study/undergraduate/courses/2027/index.htm"},
{slug:"the-university-of-manchester",name:"University of Manchester",level:"postgraduate",url:"https://www.manchester.ac.uk/study/masters/courses/list/"},
{slug:"london-school-of-economics-and-political-science",name:"London School of Economics",level:"undergraduate",url:"https://www.lse.ac.uk/study-at-lse/undergraduate/degree-programmes"},
{slug:"london-school-of-economics-and-political-science",name:"London School of Economics",level:"postgraduate",url:"https://www.lse.ac.uk/study-at-lse/graduate/degree-programmes"},
{slug:"university-of-warwick",name:"University of Warwick",level:"undergraduate",url:"https://warwick.ac.uk/study/undergraduate/courses/"},
{slug:"university-of-warwick",name:"University of Warwick",level:"postgraduate",url:"https://warwick.ac.uk/study/postgraduate/courses/"},
{slug:"university-of-bristol",name:"University of Bristol",level:"undergraduate",url:"https://www.bristol.ac.uk/study/undergraduate/subjects/"},
{slug:"university-of-bristol",name:"University of Bristol",level:"postgraduate",url:"https://www.bristol.ac.uk/study/postgraduate/2027/"}
];
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const clean=(s:string)=>s.replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&nbsp;/g," ").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g," ").trim();
function safeUrl(raw:string,base:string):string|null{try{const u=new URL(raw,base),host=new URL(base).hostname.replace(/^www\./,""),target=u.hostname.replace(/^www\./,"");if(u.protocol!=="https:"||!(target===host||target.endsWith("."+host))||/\.(pdf|png|jpe?g|gif|svg|zip|docx?)(\?|$)/i.test(u.pathname))return null;u.hash="";for(const key of [...u.searchParams.keys()])if(!["action","code","courseType","keywords"].includes(key))u.searchParams.delete(key);return u.toString().replace(/\/$/,"");}catch{return null;}}
function isCourseDetailUrl(raw:string):boolean {
  try {
    const parsed=new URL(raw);
    if(parsed.searchParams.get("action")==="view"&&parsed.searchParams.has("code"))return true;
    const path=parsed.pathname.toLowerCase().replace(/\/+$/,"");
    if(/\/(events?|open-days?|apply|applying|admissions?|fees?|funding|scholarships?|student-life|about|contact|search|departments?|part-time-study|qualifications?|graduate-prospects-careers|choosing-degree-course|teaching-supervisions|subjects?|compare|research-areas)(\/|$)/.test(path))return false;
    const segments=path.split("/").filter(Boolean);
    if(["undergraduate","undergraduate-a-z","postgraduate-taught","postgraduate-taught-a-z","postgraduate-research","postgraduate-research-a-z","a-z"].includes(segments.at(-1)||""))return false;
    const markers=["courses","course","degrees","degree","programmes","programme","programs","program"];
    const index=segments.findIndex((part)=>markers.includes(part));
    return index>=0 && segments.length>index+1;
  } catch { return false; }
}
function links(html:string,base:string):string[]{
  const found=new Set<string>(),re=/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>/gi;let m;
  while((m=re.exec(html))){
    const u=safeUrl(m[1],base);
    if(u&&isCourseDetailUrl(u))found.add(u);
  }
  return [...found].slice(0,250);
}
function courseData(html:string,url:string,entry:Entry){
  if(!isCourseDetailUrl(url))return null;
  const h1=/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  if(!h1)return null;
  const title=clean(h1);
  const generic=/^(courses?|degree programmes?(?: by subject)?|degree programs?(?: by subject)?|undergraduate courses?|postgraduate courses?|undergraduate degree programmes? by subject|postgraduate degree programmes? by subject|study|course finder|degree finder|search|events?|open days?|how to apply|applying .+|department directory|part-time study(?: at .+)?|postgraduate qualifications|undergraduate qualifications|a-z of degree programmes?|which course is right for you|research areas|course comparison|compare courses)$/i;
  if(title.length<5||title.length>180||generic.test(title)||/\b(events?|open days?|how to apply|application process|student life|fees and funding|department directory|part-time study|qualifications|graduate prospects|how to choose|how you will learn|teaching and supervisions|research areas|which course is right for you|course comparison|compare courses)\b/i.test(title))return null;
  const description=clean(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1]||"");
  const body=clean(html).slice(0,16000);
  const duration=/(?:\b\d\s*(?:-|to)\s*\d\s*years?\b|\b\d\s*years?\b)/i.exec(body)?.[0]||null;
  const qualification=/\b(BA|BSc|BEng|MEng|MA|MSc|MSt|PGDip|PGCert|LLB|LLM|PhD|DPhil|MBBS|MBChB|MSci|MRes|MBA|MPhil|MPH)\b(?:\s*\([^)]{1,30}\))?/i.exec(title)?.[0]||null;
  return{title,sourceUrl:url,description:description||null,duration,qualification,studyLevel:entry.level,academicYear:"2027/28",checkedAt:new Date().toISOString()};
}
async function getHtml(url:string):Promise<string|null>{try{const r=await fetch(url,{headers:{Accept:"text/html,application/xhtml+xml","User-Agent":"AdmitOS-CatalogueBot/1.0 (+https://admitos.in)"},cache:"no-store",signal:AbortSignal.timeout(4000)});if(!r.ok||!/text\/html|application\/xhtml\+xml/i.test(r.headers.get("content-type")||""))return null;return(await r.text()).slice(0,1200000);}catch{return null;}}
export async function POST(request:Request){const secret=process.env.CRON_SECRET;if(!secret)return reply({error:"CRON_SECRET is not configured."},503);if(request.headers.get("authorization")!==`Bearer ${secret}`)return reply({error:"Unauthorized."},401);const db=getDatabase();if(!db)return reply({error:"Persistent database is not configured."},503);try{
await db.execute(sql`CREATE TABLE IF NOT EXISTS university_course_catalogue_meta (key text PRIMARY KEY, value text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
await db.execute(sql`WITH bumped AS (
  INSERT INTO university_course_catalogue_meta(key,value) VALUES('parser_version','6')
  ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value
  WHERE university_course_catalogue_meta.value <> EXCLUDED.value
  RETURNING key
), deleted AS (
  DELETE FROM university_course_catalogue_records
  WHERE EXISTS (SELECT 1 FROM bumped)
  RETURNING 1
)
UPDATE university_course_catalogue_sync
SET pending_urls='[]'::jsonb,visited_urls='[]'::jsonb,complete=false,
    pages_processed=0,imported_count=0,last_synced_at=NULL,updated_at=now()
WHERE EXISTS (SELECT 1 FROM bumped)`);
for(const e of entries)await db.execute(sql`INSERT INTO university_course_catalogue_sync(university_slug,university_name,study_level,pending_urls) VALUES(${e.slug},${e.name},${e.level},jsonb_build_array(${e.url}::text)) ON CONFLICT(university_slug,study_level) DO UPDATE SET university_name=EXCLUDED.university_name,pending_urls=CASE WHEN jsonb_array_length(university_course_catalogue_sync.pending_urls)=0 AND NOT university_course_catalogue_sync.complete THEN jsonb_build_array(${e.url}::text) ELSE university_course_catalogue_sync.pending_urls END`);
const selected=await db.execute(sql`SELECT university_slug,university_name,study_level,pending_urls,visited_urls FROM university_course_catalogue_sync WHERE jsonb_array_length(pending_urls)>0 ORDER BY last_synced_at ASC NULLS FIRST LIMIT 6`) as unknown as Array<{university_slug:string;university_name:string;study_level:Entry["level"];pending_urls:string[];visited_urls:string[]}>;
const run:Array<{university:string;level:string;pages:number;imported:number;queued:number}>=[];
for(const state of selected){const entry=entries.find(e=>e.slug===state.university_slug&&e.level===state.study_level);if(!entry)continue;const pending:string[]=[...(state.pending_urls||[])],visited=new Set<string>(state.visited_urls||[]);let pages=0,imported=0;
for(let n=0;n<2&&pending.length;n++){const url=pending.shift();if(!url)break;if(visited.has(url))continue;visited.add(url);const html=await getHtml(url);pages++;if(!html)continue;for(const link of links(html,entry.url))if(!visited.has(link)&&!pending.includes(link)&&pending.length<1500)pending.push(link);
if(url!==entry.url.replace(/\/$/,"")){const c=courseData(html,url,entry);if(c){await db.execute(sql`INSERT INTO university_course_catalogue_records(university_slug,study_level,course_key,title,source_url,description,qualification,duration,academic_year,metadata,last_seen_at) VALUES(${entry.slug},${entry.level},${c.sourceUrl.toLowerCase()},${c.title},${c.sourceUrl},${c.description},${c.qualification},${c.duration},${c.academicYear},${JSON.stringify(c)}::jsonb,now()) ON CONFLICT(university_slug,study_level,course_key) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,qualification=EXCLUDED.qualification,duration=EXCLUDED.duration,academic_year=EXCLUDED.academic_year,metadata=EXCLUDED.metadata,last_seen_at=now(),updated_at=now()`);imported++;}}}
await db.execute(sql`UPDATE university_course_catalogue_sync SET pending_urls=${JSON.stringify(pending)}::jsonb,visited_urls=${JSON.stringify([...visited].slice(-5000))}::jsonb,complete=${pending.length===0},pages_processed=pages_processed+${pages},imported_count=(SELECT count(*)::int FROM university_course_catalogue_records WHERE university_slug=${entry.slug} AND study_level=${entry.level}),last_synced_at=now(),updated_at=now() WHERE university_slug=${entry.slug} AND study_level=${entry.level}`);run.push({university:entry.name,level:entry.level,pages,imported,queued:pending.length});}
const coverage=await db.execute(sql`SELECT university_slug,study_level,imported_count,pages_processed,complete,last_synced_at FROM university_course_catalogue_sync ORDER BY university_name,study_level`);return reply({data:{source:"official university course catalogues",run,coverage}});
}catch{return reply({error:"Catalogue sync failed; saved progress will resume on the next run."},503);}}
export function GET(request:Request){return POST(request);}
