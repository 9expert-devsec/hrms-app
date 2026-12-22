/**
 * Who approves an employee's OT requests (round 53) — the ONE place this is
 * decided. Pure and browser-safe (ตั้งค่าการลา › ผู้อนุมัติ OT computes the
 * same pair the server uses).
 *
 *   otApproverCustom false (default) → the employee's LEAVE approvers, read
 *                                      live: changing them changes OT too
 *   otApproverCustom true            → otApprover1Id / otApprover2Id
 *
 * No migration and no copying: existing employees simply follow leave.
 */
import { normalizeApprovers } from "../leaveRules.js";

/**
 * resolveOtApprovers({ custom, ot1, ot2, leave1, leave2 })
 *   → { approver1Id, approver2Id, source: "leave" | "custom" } (ids as strings, normalised)
 */
export function resolveOtApprovers({ custom = false, ot1 = null, ot2 = null, leave1 = null, leave2 = null } = {}) {
  const pair = custom ? normalizeApprovers(ot1, ot2) : normalizeApprovers(leave1, leave2);
  return { ...pair, source: custom ? "custom" : "leave" };
}

/** The same, from an Employee document (or lean object). */
export const otApproversOfEmployee = (emp) =>
  resolveOtApprovers({
    custom: emp?.otApproverCustom === true,
    ot1: emp?.otApprover1Id,
    ot2: emp?.otApprover2Id,
    leave1: emp?.leaveApprover1Id,
    leave2: emp?.leaveApprover2Id,
  });

export const OT_SOURCE_LABELS = { leave: "ตามผู้อนุมัติการลา", custom: "กำหนดเฉพาะ OT" };

/**
 * Round 58 — OT has no HR step, so an empty pair approves a request on
 * submit. That is allowed only when HR chose it:
 *   custom (otApproverCustom true) with an empty pair → "auto"
 *   following leave with an empty LEAVE pair         → "unset" (refused)
 *   any approver                                      → "set"
 */
export const OT_APPROVER_STATES = { AUTO: "auto", UNSET: "unset", SET: "set" };
export const OT_NO_APPROVER_MESSAGE = "ยังไม่ได้กำหนดผู้อนุมัติ OT — ติดต่อฝ่ายบุคคล";
export const OT_AUTO_CONFIRM = "คำขอ OT ของคนนี้จะอนุมัติอัตโนมัติ โดยไม่มีผู้ตรวจ";

/** The state of a resolved pair ({ approver1Id, approver2Id, source }). */
export function otApproverState(resolved) {
  if (resolved?.approver1Id || resolved?.approver2Id) return OT_APPROVER_STATES.SET;
  return resolved?.source === "custom" ? OT_APPROVER_STATES.AUTO : OT_APPROVER_STATES.UNSET;
}

/** The same, from an Employee document (or lean object). */
export const otApproverStateOfEmployee = (emp) => otApproverState(otApproversOfEmployee(emp));

/**
 * Employee filter: "employees this person approves" — leave (round 39) or OT.
 * An employee on custom OT approvers adds their OT pair. Used by
 * rbac/resolveRole.isLeaveApproverEmployee and approvalFlow/inbox (the tabs).
 */
export const approvedByFilter = (employeeId) => ({
  $or: [
    { leaveApprover1Id: employeeId },
    { leaveApprover2Id: employeeId },
    { otApproverCustom: true, otApprover1Id: employeeId },
    { otApproverCustom: true, otApprover2Id: employeeId },
  ],
});
