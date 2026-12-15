import "server-only";
import mongoose from "mongoose";
import OTRequest from "@/lib/models/OTRequest";
import Employee from "@/models/Employee";
import Department from "@/models/Department";
import { canAccess } from "@/lib/rbac/access";
import { getOwnEmployee } from "@/lib/rbac/scopeQueries";
import { EMPLOYEE_NAME_FIELDS, employeeDisplayName, employeeFullNameTh, employeeNameSearchText } from "@/lib/employeeName";
import { employeeCodeOf } from "@/lib/employeeCode";
import { compareDepartments } from "@/lib/departmentOrder";
import { addDays, dateKeyOf, keyToDate } from "@/lib/leave/countLeave";
import { OT_MULTIPLE_PER_DAY, canChangeOt, monthRange, readMonth, readOtFilters, tasksOf, validateOtInput } from "./rules";
import { OT_HTML_MAX, sanitizeOtHtml, tasksFromHtml } from "./richText";

/**
 * OT records (round 45): OT ของฉัน (`self_ot`, own entries only) and OT
 * ทั้งหมด (`ot_all`, everyone, Excel export). Route handlers stay thin and
 * call these; callers must have called dbConnect(). Errors are OtError with
 * an HTTP status and a Thai message.
 */

export class OtError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const NOT_FOUND = "ไม่พบรายการ OT";
/** OT ทั้งหมด rows per page. */
export const OT_PAGE_SIZE = 100;
const NO_DEPT = "none";
const NO_DEPT_LABEL = "ไม่ระบุแผนก";

const str = (v) => (v == null ? "" : String(v));
const oid = (v) => (v && mongoose.isValidObjectId(String(v)) ? new mongoose.Types.ObjectId(String(v)) : null);
const userIdOf = (session) => oid(session?.user?.id || session?.user?._id || session?.user?.sub);
const round1 = (n) => Math.round(n * 100) / 100;
const sumHours = (list) => round1(list.reduce((s, r) => s + (Number(r.hours) || 0), 0));
const rangeQuery = (from, to) => ({ $gte: keyToDate(from), $lt: keyToDate(addDays(to, 1)) });
/** Newest first: date, then when it was recorded. */
const byNewest = (a, b) => b.date - a.date || new Date(b.createdAt) - new Date(a.createdAt);

/** A record as the pages see it. */
/**
 * A record as the pages see it. `tasksHtml` is sanitised AGAIN on the way
 * out (defence in depth, same allow-list); null for records before round 49,
 * which render from `tasks` (or `reason`) as before.
 */
const entryOut = (r) => ({
  _id: str(r._id),
  date: dateKeyOf(r.date),
  hours: r.hours,
  tasks: tasksOf(r),
  tasksHtml: r.tasksHtml ? sanitizeOtHtml(r.tasksHtml) || null : null,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

async function ownEmployee(session) {
  const emp = await getOwnEmployee(session, "_id");
  if (!emp) throw new OtError("ไม่พบข้อมูลพนักงานของบัญชีนี้ กรุณาติดต่อฝ่ายบุคคล", 404);
  return emp;
}

/* ── OT ของฉัน ─────────────────────────────────────────────── */

/**
 * The caller's entries for one month ("YYYY-MM", default this month), newest
 * first, with the three stats: this month (hours, count), the calendar year
 * of that month (hours), and the latest entry overall (date, hours).
 */
export async function myOt(session, month) {
  const emp = await ownEmployee(session);
  const m = readMonth(month);
  const { from, to } = monthRange(m);
  const year = Number(m.slice(0, 4));
  const [entries, yearDocs, latest] = await Promise.all([
    OTRequest.find({ employeeId: emp._id, date: rangeQuery(from, to) }).lean(),
    OTRequest.find({ employeeId: emp._id, date: rangeQuery(`${year}-01-01`, `${year}-12-31`) }).select("hours").lean(),
    OTRequest.findOne({ employeeId: emp._id }).sort({ date: -1, createdAt: -1 }).select("date hours").lean(),
  ]);
  entries.sort(byNewest);
  return {
    month: m,
    entries: entries.map(entryOut),
    stats: {
      monthHours: sumHours(entries),
      monthCount: entries.length,
      year,
      yearHours: sumHours(yearDocs),
      latest: latest ? { date: dateKeyOf(latest.date), hours: latest.hours } : null,
    },
  };
}

/** B2: with OT_MULTIPLE_PER_DAY off, one entry per employee and day. */
async function assertDayFree(employeeId, date, exceptId = null) {
  if (OT_MULTIPLE_PER_DAY) return;
  const q = { employeeId, date: keyToDate(date) };
  if (exceptId) q._id = { $ne: exceptId };
  if (await OTRequest.exists(q)) throw new OtError("วันนี้มี OT บันทึกไว้แล้ว", 409);
}

/**
 * The submitted entry, checked. "งานที่ทำ" (round 49): `tasksHtml` from the
 * rich-text editor — capped at OT_HTML_MAX raw characters, SANITISED here,
 * and `tasks` DERIVED from the sanitised HTML (never trusted from the
 * client); an old client's plain `tasks` text is still accepted. The task
 * rules (≥ 1, ≤ OT_MAX_TASKS, each ≤ OT_MAX_TASK_LENGTH) apply to the
 * derived tasks. → { ok: true, value: { date, hours, tasks, tasksHtml|null } }
 */
function readEntry(body = {}) {
  let tasks = body.tasks;
  let tasksHtml = null;
  if (typeof body.tasksHtml === "string") {
    if (body.tasksHtml.length > OT_HTML_MAX) return { ok: false, error: `งานที่ทำยาวเกินไป (รวมรูปแบบได้ไม่เกิน ${OT_HTML_MAX.toLocaleString("en-US")} ตัวอักษร)` };
    tasksHtml = sanitizeOtHtml(body.tasksHtml);
    tasks = tasksFromHtml(tasksHtml);
  }
  const v = validateOtInput({ ...body, tasks });
  return v.ok ? { ok: true, value: { ...v.value, tasksHtml: tasksHtml || null } } : v;
}

/** POST /api/ot: the caller logs their own OT. */
export async function createOt(session, body) {
  const emp = await ownEmployee(session);
  const v = readEntry(body);
  if (!v.ok) throw new OtError(v.error, 400);
  await assertDayFree(emp._id, v.value.date);
  const uid = userIdOf(session);
  if (!uid) throw new OtError("ไม่พบผู้ใช้ในเซสชัน", 401);
  const doc = await OTRequest.create({
    employeeId: emp._id,
    userId: uid,
    date: keyToDate(v.value.date),
    hours: v.value.hours,
    tasks: v.value.tasks,
    ...(v.value.tasksHtml ? { tasksHtml: v.value.tasksHtml } : {}),
    createdBy: uid,
    updatedBy: uid,
  });
  return entryOut(doc.toObject());
}

/**
 * The entry `id` if the caller may change it (B3): the owner with
 * `self_ot`, or an `ot_all` holder. Anyone else gets the same 404 as a
 * missing id.
 */
async function changeable(session, id) {
  const _id = oid(id);
  const doc = _id ? await OTRequest.findById(_id).lean() : null;
  if (!doc) throw new OtError(NOT_FOUND, 404);
  const own = await getOwnEmployee(session, "_id");
  const ok = canChangeOt({
    isOwner: !!own && str(own._id) === str(doc.employeeId),
    ownerMaySelfServe: canAccess(session.user, "self_ot"),
    hasOtAll: canAccess(session.user, "ot_all"),
  });
  if (!ok) throw new OtError(NOT_FOUND, 404);
  return doc;
}

/** PATCH /api/ot/[id]: date, hours and tasks; sets updatedBy. Old status fields are left alone. */
export async function updateOt(session, id, body) {
  const doc = await changeable(session, id);
  const v = readEntry(body);
  if (!v.ok) throw new OtError(v.error, 400);
  await assertDayFree(doc.employeeId, v.value.date, doc._id);
  const set = { date: keyToDate(v.value.date), hours: v.value.hours, tasks: v.value.tasks, updatedBy: userIdOf(session) };
  // Plain tasks (an old client) replace the rich text too, so the two never disagree.
  const update = v.value.tasksHtml ? { $set: { ...set, tasksHtml: v.value.tasksHtml } } : { $set: set, $unset: { tasksHtml: 1 } };
  const updated = await OTRequest.findByIdAndUpdate(doc._id, update, { new: true, runValidators: true }).lean();
  return entryOut(updated);
}

/** DELETE /api/ot/[id]. */
export async function deleteOt(session, id) {
  const doc = await changeable(session, id);
  await OTRequest.deleteOne({ _id: doc._id });
  return { _id: str(doc._id) };
}

/* ── OT ทั้งหมด ────────────────────────────────────────────── */

/** Departments in HR's display order, for the แผนก filter. */
async function departmentList() {
  const list = await Department.find({}).select("_id code name sortOrder").lean();
  return list.sort(compareDepartments);
}

/**
 * Every entry matching the filters (lib/ot/rules.js readOtFilters), sorted
 * by date (newest first) then Thai name, each with its employee. Filtering by
 * name / department runs on the employees of the entries in the date range.
 */
async function filteredEntries(filters) {
  const f = readOtFilters(filters);
  const [docs, departments] = await Promise.all([OTRequest.find({ date: rangeQuery(f.from, f.to) }).lean(), departmentList()]);
  const empIds = [...new Set(docs.map((d) => str(d.employeeId)))];
  const emps = empIds.length
    ? await Employee.find({ _id: { $in: empIds.map(oid) } }).select(`_id empId empAutoId position department departmentId photoUrl photoCrop ${EMPLOYEE_NAME_FIELDS}`).lean()
    : [];
  const byId = new Map(departments.map((d) => [str(d._id), d]));
  const byCode = new Map(departments.map((d) => [d.code, d]));
  const people = new Map(
    emps.map((e) => {
      const dept = (e.departmentId ? byId.get(str(e.departmentId)) : byCode.get(e.department)) || null;
      return [
        str(e._id),
        {
          id: str(e._id),
          code: employeeCodeOf(e),
          name: employeeFullNameTh(e) || employeeDisplayName(e) || "-",
          sortName: [e.firstNameTh, e.lastNameTh].filter(Boolean).join(" ") || employeeDisplayName(e) || "",
          nickName: (e.nickName || "").trim(),
          position: (e.position || "").trim(),
          deptKey: dept ? str(dept._id) : NO_DEPT,
          deptName: dept ? dept.name || dept.code : NO_DEPT_LABEL,
          photoUrl: e.photoUrl || null,
          photoCrop: e.photoCrop || null,
          search: employeeNameSearchText(e).replace(/\s+/g, ""),
        },
      ];
    })
  );
  const missing = { id: "", code: "", name: "(ไม่พบข้อมูลพนักงาน)", sortName: "", nickName: "", position: "", deptKey: NO_DEPT, deptName: NO_DEPT_LABEL, photoUrl: null, photoCrop: null, search: "" };
  const needle = f.q.toLowerCase().replace(/\s+/g, "");
  const rows = docs
    .map((d) => ({ doc: d, emp: people.get(str(d.employeeId)) || missing }))
    .filter(({ emp }) => (!f.emp || emp.id === f.emp) && (!f.dept || emp.deptKey === f.dept) && (!needle || emp.search.includes(needle)))
    .sort((a, b) => b.doc.date - a.doc.date || a.emp.sortName.localeCompare(b.emp.sortName, "th") || new Date(a.doc.createdAt) - new Date(b.doc.createdAt));
  return { f, rows, departments };
}

/** Per person: count and hours, most hours first (then name). */
function summarize(rows) {
  const map = new Map();
  for (const { doc, emp } of rows) {
    const key = emp.id || str(doc.employeeId);
    if (!map.has(key)) map.set(key, { ...emp, id: key, count: 0, hours: 0 });
    const p = map.get(key);
    p.count += 1;
    p.hours = round1(p.hours + (Number(doc.hours) || 0));
  }
  return [...map.values()].sort((a, b) => b.hours - a.hours || a.sortName.localeCompare(b.sortName, "th"));
}

/** A person without the server-only sort / search keys. */
function personOut(person) {
  const p = { ...person };
  delete p.search;
  delete p.sortName;
  return p;
}

/** GET /api/ot/all: stats for the range, then one page of entries or the per-person summary. */
export async function allOt(filters) {
  const { f, rows, departments } = await filteredEntries(filters);
  const people = summarize(rows);
  const totalHours = sumHours(rows.map((r) => r.doc));
  const out = {
    filters: f,
    departments: departments.map((d) => ({ id: str(d._id), name: d.name || d.code })),
    stats: { totalHours, count: rows.length, people: people.length, avgHours: people.length ? round1(totalHours / people.length) : 0 },
    focus: f.emp ? personOut(people.find((p) => p.id === f.emp) || { id: f.emp, name: "", search: "", sortName: "" }) : null,
  };
  if (f.view === "summary") return { ...out, people: people.map(personOut) };
  const pages = Math.max(1, Math.ceil(rows.length / OT_PAGE_SIZE));
  const page = Math.min(f.page, pages);
  return {
    ...out,
    page,
    pages,
    pageSize: OT_PAGE_SIZE,
    rows: rows.slice((page - 1) * OT_PAGE_SIZE, page * OT_PAGE_SIZE).map(({ doc, emp }) => ({ ...entryOut(doc), employee: personOut(emp) })),
  };
}

/** The export's data: every matching entry (same filter and sort as the page) and the summary. */
export async function otExportData(filters) {
  const { f, rows } = await filteredEntries(filters);
  return { filters: f, rows: rows.map(({ doc, emp }) => ({ ...entryOut(doc), employee: emp })), people: summarize(rows) };
}
