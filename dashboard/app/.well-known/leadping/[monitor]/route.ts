import {proof} from "@/lib/leadping-contact";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(req:Request,ctx:{params:Promise<{monitor:string}>}) {
  return proof(req,(await ctx.params).monitor);
}
