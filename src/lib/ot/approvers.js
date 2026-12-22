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
