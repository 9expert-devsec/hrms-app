// src/app/api/leave/[id]/route.js
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireAnyPageApi } from "@/lib/rbac/guard";
import { canSeeLeaveDocument } from "@/lib/rbac/leaveScope";
import dbConnect from "@/lib/mongoose";
import Leave from "@/models/Leave";
import Employee from "@/models/Employee";
import { deletedAccount } from "@/lib/deletedAccount";
import { EMPLOYEE_NAME_FIELDS, employeeDisplayName, employeeFullNameTh } from "@/lib/employeeName";
import { isNewFlowLeave, leaveDocument } from "@/lib/leave/document";
import { leaveErrorResponse } from "@/lib/leave/requests";
import { sanitizeLeaveAttachments } from "@/lib/leave/attachments";

/* ---------- GET ---------- */
export async function GET(_req, { params }) {
  try {
    // Any signed-in user (every role has `dashboard`); who may read THIS leave
    // is decided per leave below (owner, approvers on it, HR signers, scopes).
    const gate = await requireAnyPageApi(["dashboard", "self_leave_document", "self_leave_history", "leave_approve"]);
    if (gate.res) return gate.res;
    const { session } = gate;

    await dbConnect();

    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ ok: false, message: "Invalid id" }, { status: 400 });
    }

    // Round 40+ leaves: the QF-HRD-001 document (lib/leave/document.js).
    // Old-flow records keep the response below (read-only old layout).
    const kind = await Leave.findById(id).select("leaveTypeId").lean();
    if (kind && isNewFlowLeave(kind)) {
      try {
        return NextResponse.json({ ok: true, document: await leaveDocument(session, id) }, { headers: { "Cache-Control": "no-store" } });
      } catch (e) {
        const { body, status } = leaveErrorResponse(e, "GET /api/leave/[id]");
        return NextResponse.json(body, { status });
      }
    }

    const leave = await Leave.findById(id)
      .populate("employeeId", "firstName lastName titleTh firstNameTh lastNameTh department departmentId position empId photoUrl")
      .populate("hodApproverId", "email role")
      .populate("hrApproverId", "email role")
      .lean();

    // Owner, a head of the owner's department, the leave scopes, superadmin.
    // Anyone else gets the same 404 as a missing id.
    const visible =
      leave && (await canSeeLeaveDocument(session, { ownerUserId: leave.userId, employee: leave.employeeId, leave }));
    if (!visible) return NextResponse.json({ ok: false, message: "ไม่พบรายการลา" }, { status: 404 });

    // An approver whose account was deleted (lib/accountLinks.js) populates
    // to null; keep the id and say so instead of dropping it. The stored
    // record is not changed.
    const raw = await Leave.findById(id).select("hodApproverId hrApproverId").lean();
    for (const field of ["hodApproverId", "hrApproverId"]) {
      if (!leave[field] && raw?.[field]) leave[field] = deletedAccount(raw[field]);
    }

    // Approvers are stored as User ids; the document shows the person's name
    // (their linked employee, formal Thai first). Read-only, not stored.
    const approverIds = ["hodApproverId", "hrApproverId"].map((f) => raw?.[f]).filter(Boolean);
    if (approverIds.length) {
      const emps = await Employee.find({ userId: { $in: approverIds } })
        .select(`userId ${EMPLOYEE_NAME_FIELDS}`)
        .lean();
      const nameOf = (uid) => {
        const emp = emps.find((e) => String(e.userId) === String(uid));
        return emp ? employeeFullNameTh(emp) || employeeDisplayName(emp) : null;
      };
      leave.hodApproverName = raw?.hodApproverId ? nameOf(raw.hodApproverId) : null;
      leave.hrApproverName = raw?.hrApproverId ? nameOf(raw.hrApproverId) : null;
    }

    return NextResponse.json({ ok: true, leave: sanitizeLeaveAttachments(leave) });
  } catch (err) {
    console.error("GET /api/leave/[id] error:", err);
    return NextResponse.json({ ok: false, message: err.message }, { status: 500 });
  }
}

/* ---------- PATCH ---------- */
export async function PATCH(req, { params }) {
  try {
    const gate = await requireAnyPageApi(["self_leave_request", "self_leave_history"]);
    if (gate.res) return gate.res;
    const { session } = gate;

    await dbConnect();

    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ ok: false, message: "Invalid id" }, { status: 400 });
    }

    const leave = await Leave.findById(id);
    if (!leave) return NextResponse.json({ ok: false, message: "ไม่พบรายการลา" }, { status: 404 });

    // เฉพาะเจ้าของ + status pending เท่านั้น
    if (String(leave.userId) !== String(session.user.id)) {
      return NextResponse.json({ ok: false, message: "ไม่มีสิทธิ์แก้ไข" }, { status: 403 });
    }
    if (leave.status !== "pending") {
      return NextResponse.json({ ok: false, message: "แก้ไขได้เฉพาะรายการที่ยังรออนุมัติ" }, { status: 400 });
    }

    const body = await req.json();
    // Round 59: attachmentUrl is no longer writable here (files come only from upload tokens).
    const allowed = ["leaveType", "startDate", "endDate", "reason"];
    for (const key of allowed) {
      if (body[key] !== undefined) leave[key] = body[key];
    }

    // คำนวณ totalDays ใหม่ถ้ามีการเปลี่ยนวันที่
    if (body.startDate || body.endDate) {
      const start = new Date(leave.startDate);
      const end = new Date(leave.endDate);
      let count = 0;
      const cur = new Date(start);
      while (cur <= end) {
        const day = cur.getDay();
        if (day !== 0 && day !== 6) count++;
        cur.setDate(cur.getDate() + 1);
      }
      leave.totalDays = count;
    }

    await leave.save();
    return NextResponse.json({ ok: true, leave: sanitizeLeaveAttachments(leave) });
  } catch (err) {
    console.error("PATCH /api/leave/[id] error:", err);
    return NextResponse.json({ ok: false, message: err.message }, { status: 500 });
  }
}

/* ---------- DELETE ---------- */
export async function DELETE(_req, { params }) {
  try {
    const gate = await requireAnyPageApi(["self_leave_request", "self_leave_history"]);
    if (gate.res) return gate.res;
    const { session } = gate;

    await dbConnect();

    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ ok: false, message: "Invalid id" }, { status: 400 });
    }

    const leave = await Leave.findById(id);
    if (!leave) return NextResponse.json({ ok: false, message: "ไม่พบรายการลา" }, { status: 404 });

    // เฉพาะเจ้าของ + status pending เท่านั้น
    if (String(leave.userId) !== String(session.user.id)) {
      return NextResponse.json({ ok: false, message: "ไม่มีสิทธิ์ยกเลิก" }, { status: 403 });
    }
    if (leave.status !== "pending") {
      return NextResponse.json({ ok: false, message: "ยกเลิกได้เฉพาะรายการที่ยังรออนุมัติ" }, { status: 400 });
    }

    leave.status = "cancelled";
    await leave.save();

    return NextResponse.json({ ok: true, leave: sanitizeLeaveAttachments(leave) });
  } catch (err) {
    console.error("DELETE /api/leave/[id] error:", err);
    return NextResponse.json({ ok: false, message: err.message }, { status: 500 });
  }
}
