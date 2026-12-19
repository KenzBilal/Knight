import {createHmac, timingSafeEqual} from "node:crypto";

// Shared, versioned wire format for the one operator-approved installation.
// Neither the installation secret nor a per-monitor key crosses the wire.
export const contact = "https://www.knightagency.tech/api/contact";
export const inbox = "receipts@checks.knightagency.tech";
export const note = "LeadPing synthetic enquiry. No response required.";
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hex = /^[a-f0-9]{64}$/;
export const hmac = (key:string, input:string) =>
  createHmac("sha256", key).update(input).digest("hex");
export function matches(actual:unknown, expected:string) {
  return typeof actual === "string" && hex.test(actual) && hex.test(expected) &&
    timingSafeEqual(Buffer.from(actual,"hex"), Buffer.from(expected,"hex"));
}
export function boundKey(root:string, monitor:string, connection:string) {
  if (!hex.test(root) || !uuid.test(monitor) || !uuid.test(connection)) throw Error("Invalid binding");
  return hmac(root, JSON.stringify(["knight-contact-v1", contact, monitor, connection]));
}
export function fresh(t:number, now=Date.now()) {
  return Number.isSafeInteger(t) && t > now-60_000 && t <= now+5_000;
}
export function proofRequest(monitor:string, connection:string, nonce:string, at:number) {
  return JSON.stringify(["ownership-v1",contact,monitor,connection,nonce,at]);
}
export function buildMessage(monitor:string,connection:string,id:string,at:number,subject?:string) {
  if (!uuid.test(monitor) || !uuid.test(connection) || !uuid.test(id)) throw Error("Invalid identifier");
  const base = {url:contact, monitor, connection, id, timestamp:at};
  if (subject === undefined) return JSON.stringify({...base,type:"connect"});
  const prefix = "LeadPing check "+id+".";
  if (typeof subject !== "string" || !subject.startsWith(prefix) || !hex.test(subject.slice(prefix.length)))
    throw Error("Invalid receipt reference");
  return JSON.stringify({...base,type:"enquiry",to:inbox,subject,message:note});
}
export function readMessage(root:string, raw:string, signature:string, now=Date.now()) {
  if (!hex.test(signature) || raw.length > 1500) throw Error("Malformed");
  const m=JSON.parse(raw);
  if (!fresh(m.timestamp,now) || (m.type!=="connect" && m.type!=="enquiry") ||
      (m.type==="enquiry" && typeof m.subject!=="string") ||
      typeof m.monitor!=="string" || typeof m.connection!=="string" || typeof m.id!=="string" ||
      buildMessage(m.monitor,m.connection,m.id,m.timestamp,m.type==="connect"?undefined:m.subject)!==raw)
    throw Error("Invalid envelope");
  const key=boundKey(root,m.monitor,m.connection);
  if (!matches(signature,hmac(key,"submit:"+raw))) throw Error("Invalid authorization");
  return {key, isCheck:m.type==="enquiry"};
}
export function verdict(key:string, raw:string, decision:"connected"|"notify"|"rejected") {
  return hmac(key, "knight-contact-v1:"+decision+":"+raw);
}
