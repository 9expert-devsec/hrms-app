// src/app/api/ot/all/route.js — OT ทั้งหมด (round 45): everyone's OT, HR / superadmin.
import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongoose";
import { requirePageApi } from "@/lib/rbac/guard";
import { allOt } from "@/lib/ot/records";
import { otErrorResponse } from "@/lib/ot/http";

export const dynamic = "force-dynamic";

/** GET ?q=&dept=&emp=&from=&to=&view=list|summary&page= */
export async function GET(req) {
  const gate = await requirePageApi("ot_all");
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const data = await allOt(new URL(req.url).searchParams);
    return NextResponse.json({ ok: true, ...data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return otErrorResponse(e, "GET /api/ot/all");
  }
}
