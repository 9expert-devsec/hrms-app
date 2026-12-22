import "server-only";
import WfhRequest from "@/models/WfhRequest";
import Employee from "@/models/Employee";
import Department from "@/models/Department";
import { employeeCodeOf } from "@/lib/employeeCode";
import { compareDepartments } from "@/lib/departmentOrder";
import { EMPLOYEE_NAME_FIELDS, employeeDisplayName, employeeFullNameTh, employeeNameSearchText } from "@/lib/employeeName";
import { HOURS_PER_DAY, dateKeyOf, keyToDate } from "@/lib/leave/countLeave";
import { getLeaveSettings } from "@/lib/leaveSettings";
import { normalizePhotoCrop } from "@/lib/photoCrop";
import { WFH_IN_EFFECT, WFH_STATUS_FILTERS, readWfhFilters } from "@/lib/wfh/rules";

/**
 * Work from home ทั้งหมด (round 48, `wfh_all` — HR and superadmin): every
 * WFH request overlapping a date range, filtered by name / department /
 * status, with the stats and the Excel export (same filter, same order).
 * Callers must have called dbConnect().
 */

export const WFH_PAGE_SIZE = 100;
const NO_DEPT = "none";
const NO_DEPT_LABEL = "ไม่ระบุแผนก";
const str = (v) => (v == null ? "" : String(v));
const bangkokToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });

export async function departmentList() {
  return (await Department.find({}).select("_id code name sortOrder").lean()).sort(compareDepartments);
}

/** The people behind a set of requests: name, code, nickname, department, photo, search text (also การลาทั้งหมด, round 55). */
export async function peopleOf(docs, departments) {
  const ids = [...new Set(docs.map((d) => str(d.employeeId)))];
  const emps = ids.length ? await Employee.find({ _id: { $in: ids } }).select(`_id empId empAutoId nickName department departmentId photoUrl photoCrop ${EMPLOYEE_NAME_FIELDS}`).lean() : [];
  const byId = new Map(departments.map((d) => [str(d._id), d]));
  const byCode = new Map(departments.map((d) => [d.code, d]));
  return new Map(
    emps.map((e) => {
      const dept = (e.departmentId ? byId.get(str(e.departmentId)) : byCode.get(e.department)) || null;
      return [
        str(e._id),
        {
          id: str(e._id),
          code: employeeCodeOf(e),
          name: employeeFullNameTh(e) || employeeDisplayName(e) || "-",
          nickName: e.nickName || "",
          sortName: [e.firstNameTh, e.lastNameTh].filter(Boolean).join(" ") || employeeDisplayName(e) || "",
          deptKey: dept ? str(dept._id) : NO_DEPT,
          deptName: dept ? dept.name || dept.code : NO_DEPT_LABEL,
          photoUrl: e.photoUrl || null,
          photoCrop: normalizePhotoCrop(e.photoCrop),
          search: employeeNameSearchText(e).replace(/\s+/g, ""),
        },
      ];
    })
  );
}

export const MISSING_PERSON = { id: "", code: "", name: "(ไม่พบข้อมูลพนักงาน)", nickName: "", sortName: "", deptKey: NO_DEPT, deptName: NO_DEPT_LABEL, photoUrl: null, photoCrop: null, search: "" };

/** Requests of a date-range query, joined with their people and filtered by q / dept, sorted. */
async function joined(query, f, departments) {
  const docs = await WfhRequest.find(query).select("-employeeSignature -step1.signature -step1Ack.signature -hrStep.signature -history").lean();
  const people = await peopleOf(docs, departments);
  const needle = f.q.toLowerCase().replace(/\s+/g, "");
  return docs
    .map((doc) => ({ doc, emp: people.get(str(doc.employeeId)) || MISSING_PERSON }))
    .filter(({ emp }) => (!f.dept || emp.deptKey === f.dept) && (!needle || emp.search.includes(needle)))
    .sort((a, b) => b.doc.startDate - a.doc.startDate || a.emp.sortName.localeCompare(b.emp.sortName, "th") || a.doc.createdAt - b.doc.createdAt);
}

const overlapping = (from, to) => ({ startDate: { $lte: keyToDate(to) }, endDate: { $gte: keyToDate(from) } });

/** A row of the table / export. */
function rowOut({ doc, emp }) {
  const employee = { ...emp };
  delete employee.search;
  delete employee.sortName;
  return {
    _id: str(doc._id),
    employee,
    unit: doc.unit,
    halfDayPeriod: doc.halfDayPeriod || null,
    startTime: doc.startTime || null,
    endTime: doc.endTime || null,
    startDate: dateKeyOf(doc.startDate),
    endDate: dateKeyOf(doc.endDate),
    totalHours: doc.totalHours || 0,
    reasonType: doc.reasonType,
    reasonDetail: doc.reasonDetail || "",
    status: doc.status,
    createdAt: doc.createdAt,
    submittedAt: doc.createdAt,
  };
}

/** Everything for the filters: the rows (all), the stats and the departments. */
async function collect(filters) {
  const f = readWfhFilters(filters);
  const departments = await departmentList();
  const statuses = WFH_STATUS_FILTERS[f.status].statuses;
  const today = bangkokToday();
  const [rows, inRangeAll, todayRows, settings] = await Promise.all([
    joined({ ...overlapping(f.from, f.to), ...(statuses ? { status: { $in: statuses } } : {}) }, f, departments),
    joined(overlapping(f.from, f.to), f, departments),
    joined({ ...overlapping(today, today), status: { $in: WFH_IN_EFFECT } }, f, departments),
    getLeaveSettings(),
  ]);
  const hoursPerDay = Number(settings?.hoursPerDay) > 0 ? Number(settings.hoursPerDay) : HOURS_PER_DAY;
  return {
    f,
    rows,
    hoursPerDay,
    departments: departments.map((d) => ({ id: str(d._id), name: d.name || d.code })),
    stats: {
      today,
      todayPeople: new Set(todayRows.map((r) => r.emp.id)).size,
      count: rows.length,
      people: new Set(rows.map((r) => r.emp.id)).size,
      pending: inRangeAll.filter((r) => WFH_STATUS_FILTERS.pending.statuses.includes(r.doc.status)).length,
    },
  };
}

/** GET /api/wfh/all: stats, departments and one page of rows. */
export async function allWfh(filters) {
  const { f, rows, stats, departments, hoursPerDay } = await collect(filters);
  const pages = Math.max(1, Math.ceil(rows.length / WFH_PAGE_SIZE));
  const page = Math.min(f.page, pages);
  return { filters: f, stats, departments, hoursPerDay, page, pages, pageSize: WFH_PAGE_SIZE, rows: rows.slice((page - 1) * WFH_PAGE_SIZE, page * WFH_PAGE_SIZE).map(rowOut) };
}

/** The export's data: every row (same filter and order) and the per-person summary of the APPROVED ones. */
export async function wfhExportData(filters) {
  const { f, rows, hoursPerDay } = await collect(filters);
  const people = new Map();
  for (const { doc, emp } of rows) {
    if (doc.status !== "approved") continue;
    const key = emp.id || str(doc.employeeId);
    if (!people.has(key)) people.set(key, { ...emp, count: 0, hours: 0 });
    const p = people.get(key);
    p.count += 1;
    p.hours += doc.totalHours || 0;
  }
  const summary = [...people.values()].sort((a, b) => b.hours - a.hours || a.sortName.localeCompare(b.sortName, "th"));
  return { filters: f, rows: rows.map(rowOut), summary, hoursPerDay };
}
