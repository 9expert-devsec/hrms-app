import "server-only";
import { getOwnEmployee } from "@/lib/rbac/scopeQueries";
import { EMPLOYEE_NAME_FIELDS } from "@/lib/employeeName";
import { LeaveError } from "@/lib/leave/errors";
import { NO_HR_SIGNER, hrSelfApproval, loadDoc, nameOf, oid, revisionOf, step1RoleOf, str, viewerOf } from "./engine";

/**
 * Cancelling after final approval — shared by leave (round 42, moved here
 * unchanged in round 48) and Work from home. Callers must have called dbConnect().
 *
 *   approved ─ asker (reason) ─► cancel_requested ─ HR signer ─┬─ approve → cancelled
 *                                                               └─ reject  → approved
 *
 * The kind adapter decides:
 *   kind.cancelRequestAllowed(doc)  when a cancel may be asked (leave A6: approved)
 *   kind.cancelByApprover           may approver (1)/(2) ask too? (WFH: yes; leave: no —
 *                                   then the cancelRequest records who asked)
 *   kind.msg.cancelOnlyApproved / notFound / alreadyActed / hrOwn,  kind.notify
 * Whatever comes back (leave: the hours, by its status) is the kind's own
 * concern. Decisions are one conditional update (409 when lost);
 * self-approval: the round-41 rule (hrSelfApproval).
 */

const REASON_MAX = 1000;

/** The asker's role on this request: "owner", "approver1" / "approver2" (when the kind allows), else null. */
export function cancelAskerRole(kind, doc, empId) {
  if (!empId) return null;
  if (str(doc.employeeId) === str(empId)) return "owner";
  return kind.cancelByApprover ? step1RoleOf(doc, str(empId)) : null;
}

/** Ask to cancel: approved → cancel_requested, with a reason. */
export async function requestCancel(kind, session, id, body = {}) {
  const lid = oid(id);
  const emp = await getOwnEmployee(session, `_id ${EMPLOYEE_NAME_FIELDS}`);
  const doc = lid ? await kind.Model.findById(lid).lean() : null;
  const role = doc && emp ? cancelAskerRole(kind, doc, emp._id) : null;
  if (!doc || !role) throw new LeaveError(kind.msg.notFound, 404);
  if (!kind.cancelRequestAllowed(doc)) throw new LeaveError(kind.msg.cancelOnlyApproved, 409);
  const reason = String(body.reason || "").trim();
  if (!reason) throw new LeaveError("กรุณาระบุเหตุผลที่ขอยกเลิก", 400, "reason");
  if (reason.length > REASON_MAX) throw new LeaveError(`เหตุผลยาวเกิน ${REASON_MAX} ตัวอักษร`, 400, "reason");

  const at = new Date();
  const userId = oid(session.user.id);
  // Who asked is recorded only where someone other than the owner may ask (the leave record is unchanged).
  const asker = kind.cancelByApprover ? { requestedByEmployeeId: emp._id, requestedByName: nameOf(emp), requestedByRole: role } : {};
  const next = await kind.Model.findOneAndUpdate(
    { _id: doc._id, status: "approved" },
    {
      $set: { status: "cancel_requested", cancelRequest: { requestedBy: userId, requestedAt: at, reason, selfApproved: false, ...asker } },
      $push: { history: { action: "cancel_requested", byUserId: userId, at, note: reason, revision: doc.revision || 1 } },
    },
    { new: true }
  );
  if (!next) throw new LeaveError(kind.msg.alreadyActed, 409);
  await kind.notify(next, "cancel_requested", session);
  return next.toObject();
}

/** HR signer: cancel_requested → cancelled (approved) or back to approved (rejected). */
export async function decideCancel(kind, session, id, body = {}) {
  const doc = await loadDoc(kind, id);
  const v = await viewerOf(session);
  if (!v.signerIds.length) throw new LeaveError(NO_HR_SIGNER, 403);
  if (!v.isSigner) throw new LeaveError("เฉพาะผู้ลงนามฝ่ายบุคคลที่กำหนดใน ตั้งค่าการลา ดำเนินการขั้นนี้ได้", 403);
  const self = hrSelfApproval({ actorEmpId: v.empId, ownerEmpId: doc.employeeId, signerIds: v.signerIds });
  if (!self.allowed) throw new LeaveError(kind.msg.hrOwn, 403);
  const decision = body.decision === "approved" ? "approved" : body.decision === "rejected" ? "rejected" : null;
  if (!decision) throw new LeaveError("คำสั่งไม่ถูกต้อง", 400);
  if (doc.status !== "cancel_requested") throw new LeaveError(kind.msg.alreadyActed, 409);
  const note = String(body.note || "").trim();
  if (note.length > REASON_MAX) throw new LeaveError(`หมายเหตุยาวเกิน ${REASON_MAX} ตัวอักษร`, 400, "note");

  const at = new Date();
  const userId = oid(session.user.id);
  const selfApproved = self.self && decision === "approved";
  const q = { _id: doc._id, status: "cancel_requested" };
  const rev = revisionOf(body);
  if (rev !== undefined) q.revision = rev;
  const next = await kind.Model.findOneAndUpdate(
    q,
    {
      $set: {
        status: decision === "approved" ? "cancelled" : "approved",
        "cancelRequest.decision": decision,
        "cancelRequest.decidedAt": at,
        "cancelRequest.decidedBy": userId,
        "cancelRequest.decidedByEmployeeId": oid(v.empId),
        "cancelRequest.decidedByName": nameOf(v.emp),
        "cancelRequest.note": note,
        "cancelRequest.selfApproved": selfApproved,
      },
      $push: {
        history: { action: decision === "approved" ? "cancel_approved" : "cancel_rejected", byUserId: userId, at, note, revision: doc.revision || 1, step: 2, selfApproved },
      },
    },
    { new: true }
  );
  if (!next) throw new LeaveError(kind.msg.alreadyActed, 409);
  await kind.notify(next, decision === "approved" ? "cancel_approved" : "cancel_rejected", session);
  return next.toObject();
}
