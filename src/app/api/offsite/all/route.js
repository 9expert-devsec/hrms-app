// src/app/api/offsite/all/route.js — HR-wide list of off-site requests (offsite_hr).
// ?status=&period=&date=&month=&year=&from=&to=&department=&q=&page= (offsiteRules readOffsiteAllFilters,
// round 55 — the export reads the same); drafts never included.
import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongoose";
import { requirePageApi } from "@/lib/rbac/guard";
import { listAllRequests, listVersion, offsiteErrorResponse } from "@/lib/offsite";
import { readOffsiteAllFilters } from "@/lib/offsiteRules";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const gate = await requirePageApi("offsite_hr");
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const sp = new URL(req.url).searchParams;
    const [out, { version }] = await Promise.all([
      listAllRequests(readOffsiteAllFilters(sp)),
      listVersion(gate.session, "all"),
    ]);
    return NextResponse.json({ ...out, version }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const { body, status } = offsiteErrorResponse(e, "all");
    return NextResponse.json(body, { status });
  }
}
