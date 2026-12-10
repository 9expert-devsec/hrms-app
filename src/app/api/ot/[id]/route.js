// src/app/api/ot/[id]/route.js — edit / delete one OT record (round 45).
import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongoose";
import { requireAnyPageApi } from "@/lib/rbac/guard";
import { deleteOt, updateOt } from "@/lib/ot/records";
import { otErrorResponse } from "@/lib/ot/http";

export const dynamic = "force-dynamic";

// The owner with self_ot, or an ot_all holder (lib/ot/records.js decides per record; anyone else → 404).
const GATE = ["self_ot", "ot_all"];

/** PATCH { date, hours, tasks } → { ok, entry }. */
export async function PATCH(req, { params }) {
  const gate = await requireAnyPageApi(GATE);
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    return NextResponse.json({ ok: true, entry: await updateOt(gate.session, id, body) });
  } catch (e) {
    return otErrorResponse(e, "PATCH /api/ot/[id]");
  }
}

export async function DELETE(req, { params }) {
  const gate = await requireAnyPageApi(GATE);
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const { id } = await params;
    return NextResponse.json({ ok: true, ...(await deleteOt(gate.session, id)) });
  } catch (e) {
    return otErrorResponse(e, "DELETE /api/ot/[id]");
  }
}
