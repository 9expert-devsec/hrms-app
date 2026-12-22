import "server-only";
import Leave from "@/models/Leave";
import LeaveType from "@/models/LeaveType";
import { HOURS_PER_DAY, dateKeyOf, keyToDate } from "@/lib/leave/countLeave";
import { getLeaveSettings } from "@/lib/leaveSettings";
import { FORM_CATEGORY_LABELS } from "@/lib/leaveRules";
import { LEAVE_ALL_PAGE_SIZE, readLeaveAllFilters } from "@/lib/leave/allRules";
import { loadLeaveUsage } from "@/lib/leave/usageLoad";
import { MISSING_PERSON, departmentList, peopleOf } from "@/lib/wfh/all";

/**
 * การลาทั้งหมด (round 55, `leave_all` — HR and superadmin): every leave
 * whose dates overlap the chosen period, filtered by name / department /
 * leave type / status, newest first, with ใช้สิทธิ์ (lib/leave/usage.js).
 * The page (allLeaves) and the Excel export (leaveExportData) build their
 * rows with the SAME function (collect). Never signatures, the reason or the
 * attachments (they can hold health details). Callers must have called
 * dbConnect().
 */

const str = (v) => (v == null ? "" : String(v));
const LEGACY_TYPE_LABELS = { ...FORM_CATEGORY_LABELS, maternity: "ลาคลอด", paternity: "ลาเพื่อดูแลภรรยาคลอด" };
// Only what the list and the export show (no reason, attachments, signatures, history).
const ROW_FIELDS = "employeeId leaveTypeId leaveTypeName leaveType unit halfDayPeriod startTime endTime startDate endDate totalHours totalDays excludedDates fiscalYear status createdAt";

/** The Mongo query of the filters (period overlap, type, status). Name and department are applied after the join. */
export function leaveAllQuery(f) {
  const q = {};
  if (f.period.range) Object.assign(q, { startDate: { $lte: keyToDate(f.period.range.to) }, endDate: { $gte: keyToDate(f.period.range.from) } });
  if (f.type) q.leaveTypeId = f.type;
  if (f.status) q.status = f.status;
  return q;
}

/** Every matching row (joined, filtered, sorted), the usage of each, and the filter lists. */
async function collect(params) {
  const f = readLeaveAllFilters(params);
  const [departments, types, settings] = await Promise.all([
    departmentList(),
    LeaveType.find({}).select("_id nameTh sortOrder isActive").sort({ sortOrder: 1, nameTh: 1 }).lean(),
    getLeaveSettings(),
  ]);
  const hoursPerDay = Number(settings?.hoursPerDay) > 0 ? Number(settings.hoursPerDay) : HOURS_PER_DAY;
  const docs = await Leave.find(leaveAllQuery(f)).select(ROW_FIELDS).lean();
  const people = await peopleOf(docs, departments);
  const needle = f.q.toLowerCase().replace(/\s+/g, "");
  const rows = docs
    .map((doc) => ({ doc, emp: people.get(str(doc.employeeId)) || MISSING_PERSON }))
    .filter(({ emp }) => (!f.dept || emp.deptKey === f.dept) && (!needle || emp.search.includes(needle)))
    .sort((a, b) => b.doc.startDate - a.doc.startDate || b.doc.createdAt - a.doc.createdAt || a.emp.sortName.localeCompare(b.emp.sortName, "th"));
  return {
    f,
    rows,
    hoursPerDay,
    departments: departments.map((d) => ({ id: str(d._id), name: d.name || d.code })),
    types: types.map((t) => ({ id: str(t._id), name: t.nameTh, active: t.isActive !== false })),
  };
}

/** A row of the table / export (usage: lib/leave/usage.js, or null = "–"). */
function rowOut({ doc, emp }, usage, hoursPerDay) {
  const employee = { ...emp };
  delete employee.search;
  delete employee.sortName;
  const hours = Number(doc.totalHours);
  const u = usage.get(str(doc._id)) || null;
  return {
    _id: str(doc._id),
    employee,
    leaveTypeName: doc.leaveTypeName || LEGACY_TYPE_LABELS[doc.leaveType] || "-",
    unit: doc.unit || "full_day",
    halfDayPeriod: doc.halfDayPeriod || null,
    startTime: doc.startTime || null,
    endTime: doc.endTime || null,
    startDate: dateKeyOf(doc.startDate),
    endDate: dateKeyOf(doc.endDate),
    // Legacy leaves have totalDays only.
    days: Number.isFinite(hours) ? Math.round((hours / hoursPerDay) * 100) / 100 : Number(doc.totalDays) || 0,
    usage: u ? { usedDays: u.usedDays, quotaDays: u.quotaDays, pending: u.pending } : null,
    status: doc.status,
    createdAt: doc.createdAt,
  };
}

/** GET /api/leave/all: one page of rows (with usage), the total, the filter lists. */
export async function allLeaves(params) {
  const { f, rows, hoursPerDay, departments, types } = await collect(params);
  const pages = Math.max(1, Math.ceil(rows.length / LEAVE_ALL_PAGE_SIZE));
  const page = Math.min(f.page, pages);
  const slice = rows.slice((page - 1) * LEAVE_ALL_PAGE_SIZE, page * LEAVE_ALL_PAGE_SIZE);
  const usage = await loadLeaveUsage(slice.map((r) => r.doc), { hoursPerDay });
  return {
    filters: { ...f, page },
    total: rows.length,
    page,
    pages,
    pageSize: LEAVE_ALL_PAGE_SIZE,
    departments,
    types,
    rows: slice.map((r) => rowOut(r, usage, hoursPerDay)),
  };
}

/** The export's data: EVERY matching row (same filter and order as the page), with usage. */
export async function leaveExportData(params) {
  const { f, rows, hoursPerDay } = await collect(params);
  const usage = await loadLeaveUsage(rows.map((r) => r.doc), { hoursPerDay });
  return { filters: f, rows: rows.map((r) => rowOut(r, usage, hoursPerDay)) };
}
