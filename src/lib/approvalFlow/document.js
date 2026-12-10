import "server-only";
import Employee from "@/models/Employee";
import { approverMode } from "@/lib/leaveRules";
import { EMPLOYEE_NAME_FIELDS } from "@/lib/employeeName";
import { iso, nameOf, oid, str } from "./engine";

/**
 * Document helpers shared by the leave form (QF-HRD-001) and the WFH form
 * (round 48) — moved, unchanged, out of lib/leave/document.js, which
 * re-exports singleApproverMirrorsBox2.
 */

/**
 * Round-44 ruling: an employee with ONE approver — only approver (1) set, or
 * (1) and (2) the same person (approverMode "single" on the request's
 * approver snapshot) — has nobody to acknowledge (round 41 creates no ack
 * task and sends no ack email), so box 2 mirrors box 1: ticked รับทราบ, the
 * same signature, name and date. Only once step 1 is APPROVED (returned or
 * pending → box 2 stays empty); never for auto-approve. Render-time only:
 * nothing is written. Two different approvers: box 2 is filled by the real
 * acknowledgement alone.
 */
export function singleApproverMirrorsBox2(doc) {
  if (!doc || doc.autoApproved || doc.step1?.auto) return false;
  if (approverMode(doc.approver1Id, doc.approver2Id) !== "single") return false;
  return doc.step1?.decision === "approved";
}

/** A step for a form box. */
export const formStep = (s) => (s ? { name: s.name || "", at: iso(s.at), signature: s.signature || "", note: s.note || "", decision: s.decision || null, role: s.role || null, auto: !!s.auto, selfApproved: !!s.selfApproved } : null);

/** box 2 (real acknowledgement, else the single-approver mirror) + the flag. */
export function box2Of(doc) {
  const realAck = !!(doc.step1Ack?.at && doc.step1Ack?.employeeId);
  const mirrored = singleApproverMirrorsBox2(doc);
  return { ack: realAck ? formStep(doc.step1Ack) : mirrored ? formStep(doc.step1) : null, ackMirrored: !realAck && mirrored };
}

/** Names / employee ids of the users in a request's history (history stores User ids). */
export async function historyPeople(doc) {
  const userIds = [...new Set((doc.history || []).map((h) => str(h.byUserId)).filter(Boolean))];
  const emps = userIds.length ? await Employee.find({ userId: { $in: userIds.map(oid) } }).select(`_id userId ${EMPLOYEE_NAME_FIELDS}`).lean() : [];
  return { namesByUser: new Map(emps.map((e) => [str(e.userId), nameOf(e)])), empIdByUser: new Map(emps.map((e) => [str(e.userId), str(e._id)])) };
}

/**
 * Timeline items from the history: completed events, newest last. `words`:
 * the kind's own labels for { submitted, withdrawn } (leave: "ส่งใบลา",
 * "ผู้ขอยกเลิกใบลา").
 */
export function historyTimeline(doc, { namesByUser, empIdByUser }, words) {
  const roleNo = (uid) => (str(empIdByUser.get(str(uid))) === str(doc.approver1Id) ? 1 : 2);
  const out = [];
  for (const h of doc.history || []) {
    const who = namesByUser.get(str(h.byUserId)) || "";
    let label = null;
    let tone = "done";
    if (h.action === "submitted") label = words.submitted;
    else if (h.action === "resubmitted") label = `ส่งใหม่ (ครั้งที่ ${h.revision || 2})`;
    else if (h.action === "approved_step1") label = h.note === "auto" ? "อนุมัติอัตโนมัติ" : `อนุมัติ (${roleNo(h.byUserId)})`;
    else if (h.action === "acknowledged") label = `รับทราบ (${roleNo(h.byUserId)})`;
    else if (h.action === "approved_hr") label = h.selfApproved ? "ฝ่ายบุคคลอนุมัติ (อนุมัติตนเอง)" : "ฝ่ายบุคคลอนุมัติ";
    else if (h.action === "returned") {
      label = h.step === 2 ? "ฝ่ายบุคคลส่งกลับแก้ไข" : "ส่งกลับแก้ไข";
      tone = "returned";
    } else if (h.action === "withdrawn") {
      label = words.withdrawn;
      tone = "returned";
    } else if (h.action === "cancel_requested") label = "ขอยกเลิก";
    else if (h.action === "cancel_approved") label = h.selfApproved ? "อนุมัติการยกเลิก (อนุมัติตนเอง)" : "อนุมัติการยกเลิก";
    else if (h.action === "cancel_rejected") {
      label = "ปฏิเสธคำขอยกเลิก";
      tone = "returned";
    }
    if (label) out.push({ label, name: h.note === "auto" ? "" : who, at: iso(h.at), tone, note: h.action === "returned" || h.action === "cancel_requested" || h.action === "cancel_rejected" ? h.note || "" : "" });
  }
  return out;
}
