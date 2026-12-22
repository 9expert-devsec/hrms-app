import "server-only";
import Leave from "@/models/Leave";
import LeaveType from "@/models/LeaveType";
import Employee from "@/models/Employee";
import LeaveSettings from "@/models/LeaveSettings";
import { HOURS_PER_DAY, dateKeyOf, keyToDate, todayKey } from "@/lib/leave/countLeave";
import { listHolidaysBetween } from "@/lib/leave/requests";
import { getLeaveSettings } from "@/lib/leaveSettings";
import { EMPLOYEE_NAME_FIELDS, employeeDisplayName, employeeFullNameTh } from "@/lib/employeeName";
import { canOpenLeaveDocument } from "@/lib/rbac/access";
import { canViewLeaveDocument } from "@/lib/rbac/scopes";
import { countedDays } from "@/lib/leave/usage";
import { loadLeaveUsage } from "@/lib/leave/usageLoad";
import { categoryOf, limitedLeave, monthRange } from "@/lib/leave/calendarRules";
import { departmentList } from "@/lib/wfh/all";

/**
 * ปฏิทินการลา (round 56): the leaves IN EFFECT that overlap a month
 * (approved, cancel_requested, legacy hod_approved) and the month's holidays.
 * Per leave: nickname, name, department, type and form category, unit,
 * status, and per counted day the used figure of lib/leave/usage.js with the
 * quota. Never the reason, attachments or signatures. Every date is a
 * Bangkok date key. Callers must have called dbConnect().
 *
 * Round 57: a viewer gets that FULL detail only for the leaves whose document
 * they may open (the same batched rule as the "เปิดใบลา" link); every other
 * leave is sent LIMITED (calendarRules.limitedLeave: who, department, days and
 * part of the day — no type, status, figures or leave id).
 */

export const CALENDAR_STATUSES = ["approved", "cancel_requested", "hod_approved"];
const NO_DEPT = "none";
const NO_DEPT_LABEL = "ไม่ระบุแผนก";
const str = (v) => (v == null ? "" : String(v));
const ROW_FIELDS = "employeeId userId leaveTypeId leaveTypeName leaveType unit halfDayPeriod startTime endTime startDate endDate totalHours totalDays excludedDates fiscalYear status approver1Id approver2Id createdAt";

/** May the viewer open each leave's document? The same rule as lib/rbac/leaveScope.js canSeeLeaveDocument, batched. */
async function documentAccess(session) {
  const user = session?.user;
  if (!user || !canOpenLeaveDocument(user)) return () => false;
  const me = str(user.employeeId);
  const signer = me ? !!(await LeaveSettings.exists({ key: "default", hrSigners: me })) : false;
  return (leave, deptId) =>
    (!!user.id && str(leave.userId) === str(user.id)) ||
    signer ||
    (!!me && [leave.approver1Id, leave.approver2Id].some((id) => id && str(id) === me)) ||
    canViewLeaveDocument(user, { ownerEmployeeId: leave.employeeId, ownerDepartmentId: deptId || null });
}

export async function leaveCalendar(session, { year, month }) {
  const { from, to } = monthRange(year, month);
  const [docs, holidays, settings, departments, types, canOpen] = await Promise.all([
    Leave.find({ status: { $in: CALENDAR_STATUSES }, startDate: { $lte: keyToDate(to) }, endDate: { $gte: keyToDate(from) } }).select(ROW_FIELDS).sort({ startDate: 1 }).lean(),
    listHolidaysBetween(from, to),
    getLeaveSettings(),
    departmentList(),
    LeaveType.find({}).select("_id nameTh formCategory isActive sortOrder").sort({ sortOrder: 1, nameTh: 1 }).lean(),
    documentAccess(session),
  ]);
  const hoursPerDay = Number(settings?.hoursPerDay) > 0 ? Number(settings.hoursPerDay) : HOURS_PER_DAY;
  const empIds = [...new Set(docs.map((d) => str(d.employeeId)))];
  const [emps, usage] = await Promise.all([
    empIds.length ? Employee.find({ _id: { $in: empIds } }).select(`_id nickName department departmentId ${EMPLOYEE_NAME_FIELDS}`).lean() : [],
    loadLeaveUsage(docs, { hoursPerDay }),
  ]);
  const deptById = new Map(departments.map((d) => [str(d._id), d]));
  const deptByCode = new Map(departments.map((d) => [d.code, d]));
  const typeById = new Map(types.map((t) => [str(t._id), t]));
  const people = new Map(
    emps.map((e) => {
      const dept = (e.departmentId ? deptById.get(str(e.departmentId)) : deptByCode.get(e.department)) || null;
      return [
        str(e._id),
        {
          nickName: (e.nickName || "").trim() || (e.firstNameTh || "").trim() || (e.firstName || "").trim() || "-",
          name: employeeFullNameTh(e) || employeeDisplayName(e) || "-",
          deptKey: dept ? str(dept._id) : NO_DEPT,
          deptName: dept ? dept.name || dept.code : NO_DEPT_LABEL,
        },
      ];
    })
  );

  const leaves = docs.map((d, i) => {
    const p = people.get(str(d.employeeId)) || { nickName: "-", name: "(ไม่พบข้อมูลพนักงาน)", deptKey: NO_DEPT, deptName: NO_DEPT_LABEL };
    const type = typeById.get(str(d.leaveTypeId));
    const u = usage.get(str(d._id)) || null;
    const hours = Number(d.totalHours);
    const deptId = p.deptKey === NO_DEPT ? null : p.deptKey;
    const perDay = u ? u.days.map((x) => ({ date: x.date, used: x.usedDays })) : countedDays(d).map((x) => ({ date: x.date, used: null }));
    if (!canOpen(d, deptId)) {
      // Only the allow-listed fields leave the server; the render key is not the leave id.
      return limitedLeave({ ...p, unit: d.unit || "full_day", halfDayPeriod: d.halfDayPeriod || null, startTime: d.startTime || null, endTime: d.endTime || null, startDate: dateKeyOf(d.startDate), endDate: dateKeyOf(d.endDate), perDay }, `r${i + 1}`);
    }
    return {
      key: str(d._id),
      limited: false,
      _id: str(d._id),
      employeeId: str(d.employeeId),
      nickName: p.nickName,
      name: p.name,
      deptKey: p.deptKey,
      deptName: p.deptName,
      typeId: str(d.leaveTypeId) || null,
      typeName: d.leaveTypeName || type?.nameTh || "ลา",
      // New leaves: the type's category; legacy ones: their old enum (maternity / paternity → other).
      formCategory: categoryOf(type?.formCategory || d.leaveType),
      unit: d.unit || "full_day",
      halfDayPeriod: d.halfDayPeriod || null,
      startTime: d.startTime || null,
      endTime: d.endTime || null,
      startDate: dateKeyOf(d.startDate),
      endDate: dateKeyOf(d.endDate),
      days: Number.isFinite(hours) ? Math.round((hours / hoursPerDay) * 100) / 100 : Number(d.totalDays) || 0,
      status: d.status,
      quotaDays: u ? u.quotaDays : null,
      usedDays: u ? u.usedDays : null,
      // Each counted day with its running total (legacy leaves: the days, no figure).
      perDay,
      canOpen: true,
    };
  });

  return {
    month: `${year}-${String(month).padStart(2, "0")}`,
    today: todayKey(),
    holidays: holidays.map(({ date, name, kind }) => ({ date, name, kind })),
    departments: departments.map((d) => ({ id: str(d._id), name: d.name || d.code })),
    types: types.filter((t) => t.isActive !== false).map((t) => ({ id: str(t._id), name: t.nameTh, formCategory: categoryOf(t.formCategory) })),
    leaves,
  };
}
