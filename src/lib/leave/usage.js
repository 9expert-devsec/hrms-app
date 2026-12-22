/**
 * Used / quota of a leave (round 55, ใช้สิทธิ์ "5/6"): how much of the
 * year's quota of that leave type the employee has used, counted in DAYS
 * (half days and hours add fractions: hours ÷ hoursPerDay). Pure and
 * browser-safe; the batched loader is lib/leave/usageLoad.js. Used by
 * การลาทั้งหมด and by the leave calendar (round 56).
 *
 * For one employee + leave type + fiscal year (`leave.fiscalYear`), the
 * leaves in effect (QUOTA_USED_STATUSES) are ordered by start date and the
 * used amount accumulates: the running total after each leave AND after each
 * counted day of it (a 2-day leave gives 5 then 6). Dates in `excludedDates`
 * (weekly days off, holidays) are not counted. A pending leave shows the
 * figure it would reach if approved: the in-effect days before it plus its
 * own. Returned, cancelled and legacy leaves (no leaveTypeId) have none.
 * Quota = the LeaveEntitlement, else the type's default — the same rule as
 * quotaSummary (lib/leave/requests.js); null = no limit.
 */
import { HOURS_PER_DAY, addDays, dateKeyOf } from "./countLeave.js";
import { QUOTA_PENDING_STATUSES, QUOTA_USED_STATUSES } from "./flow.js";

const r2 = (n) => Math.round(n * 100) / 100;
const str = (v) => (v == null ? "" : String(v));

/** "4.5", "6", "4.75" — up to 2 decimals, no trailing zeros. */
export const formatUsageDays = (n) => String(r2(Number(n) || 0));

/** "5/6", "5" (no quota limit) or "–" (no figure). */
export function usageText(u) {
  if (!u) return "–";
  return u.quotaDays == null ? formatUsageDays(u.usedDays) : `${formatUsageDays(u.usedDays)}/${formatUsageDays(u.quotaDays)}`;
}

/** Quota days of an employee / type / year: the entitlement record, else the type default (null = no limit). */
export const quotaDaysOf = (entitlement, type) => (entitlement ? entitlement.quotaDays ?? null : type?.defaultQuotaDays ?? null);

/** The group a leave counts in: employee | type | fiscal year (null for legacy leaves). */
export const usageKey = (l) => (l?.leaveTypeId && l.fiscalYear != null ? `${str(l.employeeId)}|${str(l.leaveTypeId)}|${l.fiscalYear}` : null);

/**
 * The counted days of a leave: [{ date, hours }]. full_day: start..end minus
 * excludedDates, the leave's hours spread evenly over them; half_day /
 * hourly: its one date with all its hours.
 */
export function countedDays(leave) {
  const start = dateKeyOf(leave.startDate);
  const hours = Number(leave.totalHours) || 0;
  if (!start) return [];
  if (leave.unit !== "full_day") return [{ date: start, hours }];
  const end = dateKeyOf(leave.endDate) || start;
  const skip = new Set((leave.excludedDates || []).map((x) => dateKeyOf(x?.date ?? x)).filter(Boolean));
  const days = [];
  for (let k = start, n = 0; k <= end && n < 400; k = addDays(k, 1), n += 1) if (!skip.has(k)) days.push(k);
  return days.map((date) => ({ date, hours: days.length ? hours / days.length : 0 }));
}

const startKey = (l) => dateKeyOf(l.startDate) || "";
const createdMs = (l) => (l.createdAt ? new Date(l.createdAt).getTime() : 0);
/** Order of the running total: start date, then submission time, then id. */
const before = (a, b) => startKey(a).localeCompare(startKey(b)) || createdMs(a) - createdMs(b) || str(a._id).localeCompare(str(b._id));

/**
 * Usage of every leave in ONE group (same employee, type, fiscal year):
 * Map(leaveId → { usedDays, quotaDays, pending, days: [{ date, usedDays }] }).
 * Leaves with no figure (returned, cancelled, legacy…) are absent.
 */
export function groupUsage(leaves, { quotaDays = null, hoursPerDay = HOURS_PER_DAY } = {}) {
  const hpd = Number(hoursPerDay) > 0 ? Number(hoursPerDay) : HOURS_PER_DAY;
  const out = new Map();
  const inEffect = leaves.filter((l) => QUOTA_USED_STATUSES.includes(l.status)).sort(before);
  const walk = (l, startHours) => {
    let h = startHours;
    const days = countedDays(l).map((d) => {
      h += d.hours;
      return { date: d.date, usedDays: r2(h / hpd) };
    });
    return { hours: h, days };
  };
  let hours = 0;
  for (const l of inEffect) {
    const w = walk(l, hours);
    hours = w.hours;
    out.set(str(l._id), { usedDays: r2(hours / hpd), quotaDays, pending: false, days: w.days });
  }
  for (const l of leaves) {
    if (!QUOTA_PENDING_STATUSES.includes(l.status)) continue;
    let base = 0;
    for (const e of inEffect) if (before(e, l) < 0) base += Number(e.totalHours) || 0;
    const w = walk(l, base);
    out.set(str(l._id), { usedDays: r2(w.hours / hpd), quotaDays, pending: true, days: w.days });
  }
  return out;
}

/**
 * Usage of many leaves of many groups. `allLeaves`: every in-effect and
 * pending leave of the groups needed (plus the rows themselves); `quotaOf(key)`
 * → quota days of a group. → Map(leaveId → usage).
 */
export function usageOfLeaves(allLeaves, { quotaOf = () => null, hoursPerDay = HOURS_PER_DAY } = {}) {
  const groups = new Map();
  const seen = new Set();
  for (const l of allLeaves) {
    const key = usageKey(l);
    const id = str(l._id);
    if (!key || seen.has(id)) continue;
    seen.add(id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  const out = new Map();
  for (const [key, list] of groups) for (const [id, u] of groupUsage(list, { quotaDays: quotaOf(key), hoursPerDay })) out.set(id, u);
  return out;
}
