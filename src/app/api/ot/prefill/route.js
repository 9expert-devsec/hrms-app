// GET /api/ot/prefill?request=<id> — บันทึกลง OT (round 54): the caller's own approved OT request as
// OT ของฉัน form values { date, hours, work }. Saves nothing; anyone else's id → 404.
import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongoose";
import { requirePageApi } from "@/lib/rbac/guard";
import { otPrefill } from "@/lib/ot/records";
import { otErrorResponse } from "@/lib/ot/http";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const gate = await requirePageApi("self_ot");
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const data = await otPrefill(gate.session, new URL(req.url).searchParams.get("request"));
    return NextResponse.json({ ok: true, ...data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return otErrorResponse(e, "GET /api/ot/prefill");
  }
}
