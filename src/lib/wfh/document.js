import "server-only";
import WfhRequest from "@/models/WfhRequest";
import Employee from "@/models/Employee";
import Department from "@/models/Department";
import { canAccess } from "@/lib/rbac/access";
import { EMPLOYEE_NAME_FIELDS } from "@/lib/employeeName";
import { HOURS_PER_DAY, dateKeyOf } from "@/lib/leave/countLeave";
import { WITHDRAWABLE_STATUSES } from "@/lib/leave/flow";
import { LeaveError } from "@/lib/leave/errors";
import { iso, nameOf, oid, str, submittedAt, viewerOf } from "@/lib/approvalFlow/engine";
import { box2Of, formStep, historyPeople, historyTimeline } from "@/lib/approvalFlow/document";
import { cancelAskerRole } from "@/lib/approvalFlow/cancel";
import { wfhKind } from "@/lib/wfh/kind";
import { cancelRequestOut } from "@/lib/wfh/approval";
import { WFH_SUBJECT } from "@/lib/wfh/rules";

/**
 * The WFH document (round 48): what the form ("แบบฟอร์มขออนุญาต
 * ปฏิบัติงานแบบ Work From Home (WFH)") and the document page need. Box
 * mapping = the leave form's: box 1 the step-1 decider (or auto-approve),
 * box 2 the acknowledger — or box 1 mirrored for a single approver
 * (lib/approvalFlow/document.js, shared with QF-HRD-001) — and the HR box.
 *
 * Who may open it: the requester, approver (1)/(2) on it, HR signers and
 * holders of `wfh_all` (superadmin included); anyone else gets the same 404
 * as a missing id.
 */

const NOT_FOUND = "ไม่พบคำขอ Work from home";
const WFH_WORDS = { submitted: "ส่งคำขอ", withdrawn: "ผู้ขอยกเลิกคำขอ" };

/** "WFH-2569-1A2B": the Buddhist year of the first WFH day + the id's last 4 characters. */
export function wfhCode(r) {
  const y = Number(String(dateKeyOf(r.startDate) || "").slice(0, 4)) || new Date().getUTCFullYear();
  return `WFH-${y + 543}-${str(r._id).slice(-4).toUpperCase()}`;
}

/** May this caller open the request? → { allowed, v, ownEmpId }. */
async function access(session, r) {
  const v = await viewerOf(session);
  const me = v.empId;
  const allowed =
    (!!me && (str(r.employeeId) === me || str(r.approver1Id) === me || str(r.approver2Id) === me)) || v.isSigner || canAccess(session.user, "wfh_all");
  return { allowed, v };
}

/** The document for one WFH request id, or LeaveError 404. */
export async function wfhDocument(session, id) {
  const lid = oid(id);
  const r = lid ? await WfhRequest.findById(lid).lean() : null;
  if (!r) throw new LeaveError(NOT_FOUND, 404);
  const { allowed, v } = await access(session, r);
  if (!allowed) throw new LeaveError(NOT_FOUND, 404);

  const owner = await Employee.findById(r.employeeId).select(`_id ${EMPLOYEE_NAME_FIELDS} position department departmentId`).lean();
  const [dept, people] = await Promise.all([owner?.departmentId ? Department.findById(owner.departmentId).select("name").lean() : null, historyPeople(r)]);
  const hoursPerDay = Number(v.settings?.hoursPerDay) > 0 ? Number(v.settings.hoursPerDay) : HOURS_PER_DAY;
  const role = cancelAskerRole(wfhKind, r, v.empId); // owner / approver1 / approver2 / null
  const { ack, ackMirrored } = box2Of(r);

  return {
    _id: str(r._id),
    code: wfhCode(r),
    status: r.status,
    revision: r.revision || 1,
    hoursPerDay,
    viewerRole: role,
    ownerName: nameOf(owner),
    canRequestCancel: !!role && wfhKind.cancelRequestAllowed(r),
    canEdit: role === "owner" && r.status === "returned",
    canWithdraw: role === "owner" && WITHDRAWABLE_STATUSES.includes(r.status),
    timeline: historyTimeline(r, people, WFH_WORDS),
    cancelRequest: cancelRequestOut(r.cancelRequest),
    form: {
      submittedAt: iso(submittedAt(r)),
      subject: r.subject || WFH_SUBJECT,
      addressedTo: r.addressedTo || "",
      employeeName: nameOf(owner),
      position: (owner?.position || "").trim(),
      department: dept?.name || owner?.department || "",
      unit: r.unit || "full_day",
      halfDayPeriod: r.halfDayPeriod || null,
      startTime: r.startTime || null,
      endTime: r.endTime || null,
      startDate: dateKeyOf(r.startDate),
      endDate: dateKeyOf(r.endDate),
      totalHours: r.totalHours || 0,
      reasonType: r.reasonType,
      reasonDetail: r.reasonDetail || "",
      workAddress: r.workAddress || "",
      contactPhone: r.contactPhone || "",
      contactLine: r.contactLine || "",
      contactOther: r.contactOther || "",
      employeeSignature: r.employeeSignature || "",
      autoApproved: !!r.autoApproved,
      step1: formStep(r.step1),
      ack,
      ackMirrored,
      hr: formStep(r.hrStep),
      watermark: r.status === "cancelled" ? "ยกเลิกแล้ว" : r.status === "cancel_requested" ? "ขอยกเลิก" : null,
    },
  };
}
