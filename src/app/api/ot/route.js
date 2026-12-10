// src/app/api/ot/route.js — OT ของฉัน (round 45): the caller's own OT records.
import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongoose";
import { requirePageApi } from "@/lib/rbac/guard";
import { createOt, myOt } from "@/lib/ot/records";
import { otErrorResponse } from "@/lib/ot/http";

export const dynamic = "force-dynamic";

/** GET ?month=YYYY-MM → { ok, month, entries, stats } — own entries only. */
export async function GET(req) {
  const gate = await requirePageApi("self_ot");
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const data = await myOt(gate.session, new URL(req.url).searchParams.get("month"));
    return NextResponse.json({ ok: true, ...data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return otErrorResponse(e, "GET /api/ot");
  }
}

/** POST { date, hours, tasks } → { ok, entry }. */
export async function POST(req) {
  const gate = await requirePageApi("self_ot");
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const body = await req.json().catch(() => ({}));
    return NextResponse.json({ ok: true, entry: await createOt(gate.session, body) }, { status: 201 });
  } catch (e) {
    return otErrorResponse(e, "POST /api/ot");
  }
}
