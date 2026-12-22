import "server-only";
import Leave from "@/models/Leave";
import LeaveEntitlement from "@/models/LeaveEntitlement";
import LeaveType from "@/models/LeaveType";
import { QUOTA_PENDING_STATUSES, QUOTA_USED_STATUSES } from "@/lib/leave/flow";
import { quotaDaysOf, usageKey, usageOfLeaves } from "@/lib/leave/usage";

/**
 * Batched loader of lib/leave/usage.js (round 55): for a set of leaves (any
 * employees, types, years) load every in-effect and pending leave of their
 * groups, their entitlements and their types in three queries — never one
 * query per row. → Map(leaveId → { usedDays, quotaDays, pending, days }).
 * Callers must have called dbConnect().
 */
export async function loadLeaveUsage(rows, { hoursPerDay } = {}) {
  const keyed = rows.filter((r) => usageKey(r));
  if (!keyed.length) return new Map();
  const uniq = (f) => [...new Map(keyed.map((r) => [String(f(r)), f(r)])).values()];
  const empIds = uniq((r) => r.employeeId);
  const typeIds = uniq((r) => r.leaveTypeId);
  const years = [...new Set(keyed.map((r) => r.fiscalYear))];
  const [leaves, ents, types] = await Promise.all([
    Leave.find({ employeeId: { $in: empIds }, leaveTypeId: { $in: typeIds }, fiscalYear: { $in: years }, status: { $in: [...QUOTA_USED_STATUSES, ...QUOTA_PENDING_STATUSES] } })
      .select("employeeId leaveTypeId fiscalYear status unit startDate endDate totalHours excludedDates createdAt")
      .lean(),
    LeaveEntitlement.find({ employeeId: { $in: empIds }, leaveTypeId: { $in: typeIds }, fiscalYear: { $in: years } }).select("employeeId leaveTypeId fiscalYear quotaDays").lean(),
    LeaveType.find({ _id: { $in: typeIds } }).select("defaultQuotaDays").lean(),
  ]);
  const entOf = new Map(ents.map((e) => [usageKey(e), e]));
  const typeOf = new Map(types.map((t) => [String(t._id), t]));
  const quotaOf = (key) => quotaDaysOf(entOf.get(key) || null, typeOf.get(key.split("|")[1]) || null);
  return usageOfLeaves(leaves, { quotaOf, hoursPerDay });
}
