import "server-only";
import Employee from "@/models/Employee";
import LeaveType from "@/models/LeaveType";
import { canAccess } from "@/lib/rbac/access";
import { canSeeLeaveDocument } from "@/lib/rbac/leaveScope";
import { getSignature } from "@/lib/offsite";
import { HOURS_PER_DAY, dateKeyOf } from "@/lib/leave/countLeave";
import { LeaveError, quotaSummary } from "@/lib/leave/requests";
import { fiscalYearStats } from "@/lib/leave/stats";
import { ALREADY_ACTED, leaveKind } from "@/lib/leave/kind";
import * as flow from "@/lib/approvalFlow/engine";
import { listItem } from "@/lib/approvalFlow/inbox";
import { publicAttachmentList } from "@/lib/leave/attachments";

/**
 * Leave approval (QF-HRD-001), round 41. Callers must have called dbConnect().
 *
 *   pending_approval ─ approver (1) or (2), the FIRST to act decides ─┐
 *        approve → pending_hr; the other approver gets a รับทราบ task │
 *        return  → returned (reason required)                         │
 *   pending_hr ─ an HR signer (ตั้งค่าการลา) ─ approve → approved      │
 *                                             return  → returned       │
 *   รับทราบ never blocks HR; it stays open after `approved`, and closes
 *   when the leave is returned or cancelled.
 *
 * Round 47: the step logic is the shared approval engine
 * (lib/approvalFlow/engine.js) run with the leave KIND (lib/leave/kind.js) —
 * same messages, statuses, history and emails; Work from home runs the same
 * engine. The lists of the approval page are shared too
 * (lib/approvalFlow/inbox.js, re-exported here). What stays leave-only: the
 * detail panel's quota, HR stats, attachments, last leave and the cancel
 * request after approval (lib/leave/cancel.js).
 */

export { ALREADY_ACTED };
export const NO_HR_SIGNER = flow.NO_HR_SIGNER;
export const ROLE_LABELS = { approver1: "ผู้อนุมัติ (1)", approver2: "ผู้อนุมัติ (2)", acknowledger: "ผู้รับทราบ", hr: "ฝ่ายบุคคล" };
export const viewerOf = flow.viewerOf;
export const hrSelfApproval = flow.hrSelfApproval;
export { fiscalYearStats };
export { APPROVAL_TABS, approvalCounts, approvalTabs, listApprovals } from "@/lib/approvalFlow/inbox";

const hoursPerDayOf = (s) => (Number(s?.hoursPerDay) > 0 ? Number(s.hoursPerDay) : HOURS_PER_DAY);
const { str, iso } = flow;

/* ── actions ────────────────────────────────────────────────── */

/** Step 1: approver (1) or (2). decision: approved | returned. */
export const decideStep1 = (session, id, body) => flow.decideStep1(leaveKind, session, id, body);

/** รับทราบ by the other approver. Allowed after HR; not once returned / cancelled. */
export const acknowledgeLeave = (session, id, body) => flow.acknowledge(leaveKind, session, id, body);

/** HR step: an HR signer only. decision: approved | returned. */
export const decideHr = (session, id, body) => flow.decideHr(leaveKind, session, id, body);

/* ── one leave ──────────────────────────────────────────────── */

/** May the caller open this leave on the approval page? */
async function canViewApproval(session, leave, v) {
  if (flow.namedOn(session, leave, v)) return true;
  const owner = await Employee.findById(leave.employeeId).select("_id departmentId department").lean();
  return canSeeLeaveDocument(session, { ownerUserId: leave.userId, employee: owner });
}

/** Everything the detail panel needs, serialised, plus the caller's actions. */
export async function approvalDetail(session, id) {
  const leave = await flow.loadDoc(leaveKind, id);
  const v = await flow.viewerOf(session);
  if (!(await canViewApproval(session, leave, v))) throw new LeaveError("ไม่พบใบลา", 404);
  const hoursPerDay = hoursPerDayOf(v.settings);

  const approverIds = [leave.approver1Id, leave.approver2Id].filter(Boolean).map(str);
  const [emps, hrSigners, type] = await Promise.all([
    flow.employeesById([str(leave.employeeId), ...approverIds]),
    flow.signerNames(v.signerIds),
    leave.leaveTypeId ? LeaveType.findById(leave.leaveTypeId).lean() : null,
  ]);

  // คงเหลือ X → Y: the quota minus APPROVED hours (this leave excluded).
  let quota = null;
  if (type && leave.fiscalYear != null) {
    const q = (await quotaSummary(leave.employeeId, [leave.fiscalYear], [type], { excludeLeaveId: leave._id }))[leave.fiscalYear][str(type._id)];
    if (q.quotaDays !== null) {
      const before = q.quotaDays * hoursPerDay - q.usedHours;
      quota = { before, after: before - (leave.totalHours || 0) };
    }
  }

  const { self, actions: steps } = flow.stepActions(leave, v);
  const actions = {
    ...steps,
    cancel: leave.status === "cancel_requested" && v.isSigner && self.allowed,
    cancelSelf: leave.status === "cancel_requested" && v.isSigner && self.allowed && self.self,
  };
  // Cancel decisions are not signed on the form; only the other steps need a signature.
  const anyAction = !!(actions.step1 || actions.acknowledge || actions.hr);
  const profileSignature = anyAction && v.emp ? !!(await getSignature(v.emp._id))?.png : false;

  return {
    hoursPerDay,
    leave: {
      ...listItem("leave", leave, emps.get(str(leave.employeeId)), null),
      fiscalYear: leave.fiscalYear ?? null,
      reason: leave.reason || "",
      contactDuringLeave: leave.contactDuringLeave || "",
      excludedDates: (leave.excludedDates || []).map((x) => ({ date: dateKeyOf(x.date), reason: x.reason || "" })),
      lastLeave: leave.lastLeaveSnapshot
        ? { ...leave.lastLeaveSnapshot, startDate: dateKeyOf(leave.lastLeaveSnapshot.startDate), endDate: dateKeyOf(leave.lastLeaveSnapshot.endDate) }
        : null,
      // Round 59: position, name, type, size — never a URL or public id (files open via /api/leave/download).
      attachments: publicAttachmentList(leave).map((x) => ({ ...x, name: x.name || "ไฟล์แนบ" })),
      autoApproved: !!leave.autoApproved,
      approvers: approverIds.map((aid, i) => ({ role: i === 0 ? "approver1" : "approver2", name: emps.get(aid)?.name || "-" })),
      step1: flow.stepOut(leave.step1),
      ack: flow.stepOut(leave.step1Ack),
      hr: flow.stepOut(leave.hrStep),
      returnInfo: leave.returnInfo ? { step: leave.returnInfo.step, byName: leave.returnInfo.byName || "", at: iso(leave.returnInfo.at), reason: leave.returnInfo.reason || "" } : null,
      withdrawnAt: iso(leave.withdrawnAt),
      cancelRequest: leave.cancelRequest
        ? {
            requestedAt: iso(leave.cancelRequest.requestedAt),
            reason: leave.cancelRequest.reason || "",
            decision: leave.cancelRequest.decision || null,
            decidedAt: iso(leave.cancelRequest.decidedAt),
            decidedByName: leave.cancelRequest.decidedByName || "",
            note: leave.cancelRequest.note || "",
            selfApproved: !!leave.cancelRequest.selfApproved,
          }
        : null,
    },
    quota,
    hrSigners,
    noSigner: !v.signerIds.length,
    viewerName: v.emp ? flow.nameOf(v.emp) : "",
    stats: v.isSigner || canAccess(session.user, "scope_leave_hr_step") ? await fiscalYearStats(leave) : null,
    actions,
    profileSignature,
  };
}
