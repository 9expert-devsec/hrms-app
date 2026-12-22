// /api/leave-settings/ot-approvers/[employeeId] — who approves this employee's OT requests (round 53).
//   PUT    { approver1Id, approver2Id } → the OT pair, otApproverCustom = true (กำหนดเฉพาะ OT)
//   DELETE → otApproverCustom = false (กลับไปใช้ตามการลา: the leave approvers, read live); the OT pair is cleared
// Same guard and validation as the leave approver route (lib/leaveSettings.js checkApproverPair).
import { NextResponse } from "next/server";
import mongoose from "mongoose";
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
    await Employee.updateOne({ _id: employeeId }, { $set: { otApproverCustom: true, otApprover1Id: approver1Id, otApprover2Id: approver2Id } });
    return json({ ok: true, otCustom: true, ot1Id: approver1Id, ot2Id: approver2Id });
  } catch (e) {
    console.error("[leave-settings/ot-approvers][PUT] error:", e?.message);
    return json({ ok: false, message: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, 500);
  }
}

export async function DELETE(_req, { params }) {
  const gate = await requirePageApi("leave_settings");
  if (gate.res) return gate.res;
  try {
    const { employeeId } = await params;
    if (!mongoose.isValidObjectId(employeeId)) return json({ ok: false, message: "ไม่พบพนักงาน" }, 404);
    await dbConnect();
    const res = await Employee.updateOne({ _id: employeeId }, { $set: { otApproverCustom: false, otApprover1Id: null, otApprover2Id: null } });
    if (!res.matchedCount) return json({ ok: false, message: "ไม่พบพนักงาน" }, 404);
    return json({ ok: true, otCustom: false, ot1Id: null, ot2Id: null });
  } catch (e) {
    console.error("[leave-settings/ot-approvers][DELETE] error:", e?.message);
    return json({ ok: false, message: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, 500);
  }
}
