import {open,mkdir} from "node:fs/promises";
import {createHash,timingSafeEqual} from "node:crypto";
import {noStore} from "../../_auth";
import {larkAccessToken} from "../_tokens";
import {eml} from "../scheduled/route";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const FROM="sales@aidigitalprime.co.uk",TO="andreiacalinescu@gmail.com";
const SUBJECT="Could your business miss enquiries?";
const BODY=[
"Hi Tracelio team,",
"I'm Andrei, the founder and CEO of AI Digital Prime.",
"I started AI Digital Prime in 2026 with a simple belief: small businesses shouldn't have to choose between looking after the customer in front of them and answering the next potential customer calling.",
"Imagine your team is busy helping a customer with a vehicle tracking installation. Another caller gets in touch to ask about fitting a tracker or protecting their vehicle, but everyone is occupied. That enquiry could represent someone ready to buy — and if they can't reach anyone, they might simply call another provider.",
"Our mission is to help local businesses protect opportunities like these, make it easier for customers to reach them, and give teams more time to focus on what they do best.",
"We're offering a one-month free trial with 50 call minutes included, so you can see whether it suits your business before paying for the subscription. After the free month, the plan you select will renew automatically at its standard monthly rate. We'll show you the price, first payment date and cancellation terms before you sign up.",
"If you'd like to see what this could mean for your business, simply reply to this email and we can arrange a 15-minute Zoom meeting with our team. We'll show you a live example of how calls can be handled, how enquiries can be captured, and how this could fit around your opening hours and the way you work. You'll be able to ask questions and decide whether it's a good fit — no pressure or obligation."
].join("\n\n");
function allowed(req:Request){
 const secret=process.env.AIDP_CRM_BRIDGE_SECRET||"",auth=req.headers.get("authorization")||"";
 return secret.length>=40&&auth.startsWith("Bearer ")&&timingSafeEqual(createHash("sha256").update(secret).digest(),createHash("sha256").update(auth.slice(7)).digest());
}
async function larkPost(token:string,path:string,data:Record<string,unknown>){
 const r=await fetch("https://open.larksuite.com/open-apis/mail/v1/user_mailboxes/"+encodeURIComponent(FROM)+path,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json; charset=utf-8"},body:JSON.stringify(data),signal:AbortSignal.timeout(25000)});
 const j=await r.json() as {code?:number;msg?:string;data?:Record<string,unknown>};
 if(!r.ok||j.code!==0)throw Error("Lark API error "+r.status+" code "+String(j.code)+" "+String(j.msg).slice(0,150));
 return j.data||{};
}
export async function GET(req:Request){
 if(!allowed(req))return noStore({error:"Not authorised"},401);
 return noStore({ok:true,to:TO,subject:SUBJECT,bulkSendEnabled:process.env.LARK_SEND_ENABLED==="true",renderer:"live-outreach-html",preview:BODY.slice(0,200)});
}
export async function POST(req:Request){
 if(!allowed(req))return noStore({error:"Not authorised"},401);
 if(req.headers.get("x-aidp-one-test")!=="gmail-mobile-trial-preview-20261129")return noStore({error:"One-test approval header required"},400);
 const root=process.env.AIDP_USAGE_DATA_DIR||"/data/aidp-usage";
 try{
  await mkdir(root,{recursive:true});
  try{const claim=await open(root+"/gmail-mobile-trial-preview-20261129-one-time.claim","wx",0o600);await claim.close();}
  catch(e){if((e as NodeJS.ErrnoException).code==="EEXIST")return noStore({ok:false,error:"Already attempted; duplicate send blocked"},409);throw e;}
  const raw=await eml(TO,SUBJECT,BODY,"https://aidigitalprime.co.uk/outreach/unsubscribe","AI Receptionist");
  const token=await larkAccessToken(),draft=await larkPost(token,"/drafts",{raw});
  const id=String((draft.draft as {id?:string}|undefined)?.id||draft.draft_id||"");
  if(!id)throw Error("Draft ID missing; no send confirmed");
  const sent=await larkPost(token,"/drafts/"+encodeURIComponent(id)+"/send",{});
  if(typeof sent.message_id!=="string"||!sent.message_id)throw Error("Send not confirmed by Lark; check Sent before retrying");
  return noStore({ok:true,to:TO,subject:SUBJECT,messageId:sent.message_id,sent:true,design:"current branded outcome-based campaign"});
 }catch(e){return noStore({ok:false,error:String(e instanceof Error?e.message:e)},503)}
}