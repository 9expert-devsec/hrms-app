// PUT /api/leave-settings/approvers/[employeeId] { approver1Id, approver2Id } — who approves this employee's leave.
// The checks live in lib/leaveSettings.js checkApproverPair (shared with ผู้อนุมัติ OT, round 53).
import { NextResponse } from "next/server";
import { requirePageApi } from "@/lib/rbac/guard";
import dbConnect from "@/lib/mongoose";
import Employee from "@/models/Employee";
import { checkApproverPair } from "@/lib/leaveSettings";

const NO_STORE = { "Cache-Control": "no-store" };
const json = (body, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function PUT(req, { params }) {
  const gate = await requirePageApi("leave_settings");
  if (gate.res) return gate.res;
  try {
    const { employeeId } = await params;
    const body = await req.json().catch(() => null);
    await dbConnect();
    const pair = await checkApproverPair(employeeId, body);
    if (!pair.ok) return json({ ok: false, message: pair.message, ...(pair.field ? { field: pair.field } : {}) }, pair.status);
    const { approver1Id, approver2Id } = pair;
    await Employee.updateOne({ _id: employeeId }, { $set: { leaveApprover1Id: approver1Id, leaveApprover2Id: approver2Id } });
    return json({ ok: true, approver1Id, approver2Id });
  } catch (e) {
    console.error("[leave-settings/approvers][PUT] error:", e?.message);
    return json({ ok: false, message: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, 500);
  }
}
