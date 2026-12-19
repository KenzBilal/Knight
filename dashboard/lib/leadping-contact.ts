import {boundKey,contact,fresh,hmac,inbox,matches,note,proofRequest,readMessage,uuid,verdict} from "./knight-wire";

const headers={"Cache-Control":"private, no-store, max-age=0","X-Robots-Tag":"noindex"};
const deny=()=>new Response(null,{status:404,headers});
function installation(req:Request,path:string) {
  const key=process.env.LEADPING_KNIGHT_CONTACT_SECRET;
  const url=new URL(req.url);
  if (process.env.VERCEL_ENV!=="production" || process.env.VERCEL_PROJECT_ID!=="prj_7xaw0tHJC31X6K1Lm1ePB5pwp0sd" ||
      process.env.VERCEL_GIT_COMMIT_REF!=="master" || !key || !/^[a-f0-9]{64}$/.test(key) ||
      req.headers.get("host")!=="www.knightagency.tech" || url.protocol!=="https:" ||
      url.hostname!=="www.knightagency.tech" || url.port || url.search || url.pathname!==path)
    throw Error("Inactive installation");
  return key;
}
function number(req:Request) {
  const at=Number(req.headers.get("x-leadping-time"));
  if(!fresh(at))throw Error("Expired");
  return at;
}

// The readiness path is separate from monitor ownership. It cannot authorize a form or send mail.
export function proof(req:Request, monitor:string) {
  try {
    const root=installation(req,"/.well-known/leadping/"+monitor);
    if (req.method!=="GET" || (monitor!=="status" && !uuid.test(monitor))) return deny();
    const nonce=req.headers.get("x-leadping-challenge")??"";
    if (!uuid.test(nonce)) return deny();
    const at=number(req);
    const connection=req.headers.get("x-leadping-connection")??"";
    const ready=monitor==="status";
    if (ready && connection!=="") return deny();
    const key=ready?hmac(root,"knight-readiness-v1"):boundKey(root,monitor,connection);
    const input=proofRequest(monitor,connection,nonce,at);
    if (!matches(req.headers.get("x-leadping-signature"),hmac(key,"challenge:"+input)))return deny();
    return Response.json({proof:hmac(key,"proof:"+input)},{headers});
  } catch {return deny();}
}

async function readBody(req:Request) {
  if (Number(req.headers.get("content-length"))>1500 || req.headers.get("content-type")!=="application/json" ||
      req.headers.has("content-encoding")) throw Error("Invalid body");
  const stream=req.body?.getReader();
  if (!stream)throw Error("Missing body");
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let raw="", bytes=0;
  try {
    for (;;) {
      const {done,value}=await stream.read();
      if(done) return raw+decoder.decode();
      bytes+=value.byteLength;
      if(bytes>1500)throw Error("Invalid body");
      raw+=decoder.decode(value,{stream:true});
    }
  } catch(e) {await stream.cancel().catch(()=>{}); throw e;}
}

// No lead writes or outbound mail here. Only the leased LeadPing worker can redeem
// a signed notification decision for the exact job, with a provider idempotency key.
const seen=new Map<string,number>();
export async function monitorContact(req:Request,validate:(value:Record<string,string>)=>unknown) {
  try {
    const root=installation(req,new URL(contact).pathname);
    if (req.method!=="POST") return deny();
    const raw=await readBody(req);
    const signature=req.headers.get("x-leadping-signature")??"";
    const {key,isCheck}=readMessage(root,raw,signature);
    const now=Date.now();
    for(const [entry,until] of seen) if(until<=now) seen.delete(entry);
    if (seen.has(signature) || seen.size>=64) return deny();
    seen.set(signature,now+66_000);
    const rejected=isCheck && !!validate({firstName:"LeadPing",lastName:"Check",workEmail:inbox,
      companyName:"LeadPing",teamSize:"1-10",useCase:"agency",annualRevenue:"<100k",contactMethod:"email",
      currentWorkflow:note});
    const decision=rejected?"rejected":isCheck?"notify":"connected";
    return Response.json({ack:verdict(key,raw,decision)},{status:rejected?422:200,headers});
  } catch {return deny();}
}
