import "server-only";
import Leave from "@/models/Leave";
import { FORM_CATEGORIES } from "@/lib/leaveRules";

/**
 * HR stats "สถิติการลาในปีงบประมาณนี้": the requester's APPROVED hours in
 * the leave's fiscal year per form category (other types → อื่นๆ), this
 * leave excluded; plus this leave in its own row. Moved unchanged from
 * lib/leave/approval.js (round 47), which re-exports it.
 */
export async function fiscalYearStats(leave) {
  const rows = Object.fromEntries(FORM_CATEGORIES.map((c) => [c, { before: 0, now: 0 }]));
  if (leave.fiscalYear != null) {
    const sums = await Leave.aggregate([
      { $match: { employeeId: leave.employeeId, fiscalYear: leave.fiscalYear, status: "approved", _id: { $ne: leave._id } } },
      { $group: { _id: "$leaveType", hours: { $sum: "$totalHours" } } },
    ]);
    for (const s of sums) rows[FORM_CATEGORIES.includes(s._id) ? s._id : "other"].before += s.hours || 0;
  }
  rows[FORM_CATEGORIES.includes(leave.leaveType) ? leave.leaveType : "other"].now = leave.totalHours || 0;
  return FORM_CATEGORIES.map((c) => ({ category: c, before: rows[c].before, now: rows[c].now, total: rows[c].before + rows[c].now }));
}
