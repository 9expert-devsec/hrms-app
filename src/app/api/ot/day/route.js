// GET /api/ot/day?date=YYYY-MM-DD — OT ของฉัน form notice (round 54): is the date a holiday, and has the
// caller an approved / pending OT request for it? → { ok, date, dayType, dayReason, request }.
import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongoose";
import { requirePageApi } from "@/lib/rbac/guard";
import { myOtDay } from "@/lib/ot/records";
import { otErrorResponse } from "@/lib/ot/http";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const gate = await requirePageApi("self_ot");
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const data = await myOtDay(gate.session, new URL(req.url).searchParams.get("date"));
    return NextResponse.json({ ok: true, ...data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return otErrorResponse(e, "GET /api/ot/day");
  }
}
