import "server-only";
import WfhRequest from "@/models/WfhRequest";
import Leave from "@/models/Leave";
import Department from "@/models/Department";
import { getOwnEmployee } from "@/lib/rbac/scopeQueries";
import { getSignature } from "@/lib/offsite";
import { getLeaveSettings, weeklyDaysOffOf } from "@/lib/leaveSettings";
import { signaturePngError } from "@/lib/signaturePng";
import { HOURS_PER_DAY, LEAVE_UNITS, countLeave, dateKeyOf, keyToDate, parseDateKey, todayKey } from "@/lib/leave/countLeave";
import { thaiDateRange } from "@/lib/leave/format";
import { STATUS_CHIPS } from "@/lib/leave/flow";
import { LeaveError } from "@/lib/leave/errors";
import { approvalPathOf, listHolidaysBetween } from "@/lib/leave/requests";
import { nameOf, oid, ownDoc, signerNames, str, submissionState, withdraw } from "@/lib/approvalFlow/engine";
import { wfhKind } from "@/lib/wfh/kind";
import { notifyWfh } from "@/lib/wfh/notify";
import {
  LEAVE_BLOCKING_STATUSES,
  WFH_ADDRESS_MAX,
  WFH_BLOCKING_STATUSES,
  WFH_CONTACT_MAX,
  WFH_DETAIL_MAX,
  WFH_REASON_TYPES,
  WFH_SUBJECT,
} from "@/lib/wfh/rules";

/**
 * Work from home requests (round 47): submit, resubmit, withdraw, the
 * /dashboard/wfh page and its history. Counting is the leave engine's
 * (lib/leave/countLeave.js: weekly days off + holidays), approvers and HR
 * signers are the leave flow's, the steps run on lib/approvalFlow/engine.js.
 * No quota. Every rule is checked here; client totals are ignored.
 */

const ADDRESSED_TO_HR = "ฝ่ายบุคคล";
const hoursPerDayOf = (s) => (Number(s?.hoursPerDay) > 0 ? Number(s.hoursPerDay) : HOURS_PER_DAY);
const clean = (v) => (typeof v === "string" ? v.trim() : "");

/**
 * D1 — a WFH request may not overlap (by date) the same employee's other
 * live WFH request or their pending / approved leave. Returns the Thai
 * message naming the clash, or null. The ONE place this is decided.
 */
export async function wfhOverlapError(employeeId, startKey, endKey, { excludeId = null } = {}) {
  const range = { startDate: { $lte: keyToDate(endKey) }, endDate: { $gte: keyToDate(startKey) } };
  const [wfh, leave] = await Promise.all([
    WfhRequest.findOne({ employeeId, status: { $in: WFH_BLOCKING_STATUSES }, ...range, ...(excludeId ? { _id: { $ne: oid(excludeId) } } : {}) })
      .select("startDate endDate status")
      .lean(),
    Leave.findOne({ employeeId, status: { $in: [...LEAVE_BLOCKING_STATUSES, "pending", "hod_approved"] }, ...range })
      .select("startDate endDate status leaveTypeName leaveType")
      .lean(),
  ]);
  const label = (s) => STATUS_CHIPS[s]?.label || s;
  if (wfh) return `ช่วงวันที่ซ้ำกับคำขอ Work from home อื่นของคุณ (${thaiDateRange(wfh.startDate, wfh.endDate)} · ${label(wfh.status)})`;
  if (leave) return `ช่วงวันที่ซ้ำกับใบลา${leave.leaveTypeName ? ` (${leave.leaveTypeName})` : ""} ${thaiDateRange(leave.startDate, leave.endDate)} · ${label(leave.status)}`;
  return null;
}

/** Checks a submitted form and returns the fields to store. `existing`: the request being resubmitted. */
async function prepareWfh(session, body = {}, { existing = null } = {}) {
  const emp = await getOwnEmployee(session, null);
  if (!emp) throw new LeaveError("บัญชีนี้ยังไม่ได้ผูกกับข้อมูลพนักงาน", 403);
  const settings = await getLeaveSettings();
  const hoursPerDay = hoursPerDayOf(settings);

  const unit = body.unit;
  if (!LEAVE_UNITS.includes(unit)) throw new LeaveError("กรุณาเลือกรูปแบบ (เต็มวัน / ครึ่งวัน / ช่วงเวลา)", 400, "unit");
  const startKey = parseDateKey(body.startDate);
  const input = {
    unit,
    startDate: startKey,
    endDate: unit === "full_day" ? parseDateKey(body.endDate) : startKey,
    halfDayPeriod: unit === "half_day" ? body.halfDayPeriod : undefined,
    startTime: unit === "hourly" ? body.startTime : undefined,
    endTime: unit === "hourly" ? body.endTime : undefined,
  };
  const holidays = startKey && input.endDate && input.endDate >= startKey ? await listHolidaysBetween(startKey, input.endDate) : [];
  const count = countLeave(input, { weeklyDaysOff: weeklyDaysOffOf(settings), holidays, hoursPerDay });
  if (count.error) throw new LeaveError(count.error, 400, "dates");

  const reasonType = body.reasonType;
  if (!WFH_REASON_TYPES.includes(reasonType)) throw new LeaveError("กรุณาเลือกสาเหตุ", 400, "reasonType");
  const reasonDetail = clean(body.reasonDetail);
  if (!reasonDetail) throw new LeaveError("กรุณาระบุรายละเอียดของสาเหตุ", 400, "reasonDetail");
  if (reasonDetail.length > WFH_DETAIL_MAX) throw new LeaveError(`รายละเอียดสาเหตุยาวเกิน ${WFH_DETAIL_MAX} ตัวอักษร`, 400, "reasonDetail");
  const workAddress = clean(body.workAddress);
  if (!workAddress) throw new LeaveError("กรุณาระบุที่อยู่ที่ปฏิบัติงานแบบ WFH", 400, "workAddress");
  if (workAddress.length > WFH_ADDRESS_MAX) throw new LeaveError(`ที่อยู่ยาวเกิน ${WFH_ADDRESS_MAX} ตัวอักษร`, 400, "workAddress");
  const contacts = { contactPhone: clean(body.contactPhone), contactLine: clean(body.contactLine), contactOther: clean(body.contactOther) };
  if (!Object.values(contacts).some(Boolean)) throw new LeaveError("กรุณากรอกช่องทางติดต่ออย่างน้อย 1 ช่องทาง", 400, "contact");
  if (Object.values(contacts).some((c) => c.length > WFH_CONTACT_MAX)) throw new LeaveError(`ช่องทางติดต่อยาวเกิน ${WFH_CONTACT_MAX} ตัวอักษร`, 400, "contact");

  const clash = await wfhOverlapError(emp._id, input.startDate, input.endDate, { excludeId: existing?._id });
  if (clash) throw new LeaveError(clash, 409, "dates");

  const path = await approvalPathOf(emp);
  if (path.mode === "missing") throw new LeaveError("ยังไม่ได้กำหนดผู้อนุมัติ — ติดต่อฝ่ายบุคคล", 400, "approvers");

  // Signature: the profile signature; a drawn one only when none is saved.
  const saved = await getSignature(emp._id);
  let signature = saved?.png || null;
  if (!signature) {
    const drawn = body.employeeSignature || null;
    if (!drawn) throw new LeaveError("กรุณาลงลายเซ็นก่อนส่งคำขอ", 400, "signature");
    const sigError = signaturePngError(drawn);
    if (sigError) throw new LeaveError(sigError, 400, "signature");
    signature = drawn;
  }

  const fields = {
    employeeId: emp._id,
    unit,
    halfDayPeriod: input.halfDayPeriod,
    startTime: input.startTime,
    endTime: input.endTime,
    startDate: keyToDate(input.startDate),
    endDate: keyToDate(input.endDate),
    totalHours: count.totalHours,
    excludedDates: count.excluded.map((x) => ({ date: keyToDate(x.date), reason: x.reason })),
    reasonType,
    reasonDetail,
    workAddress,
    ...contacts,
    subject: WFH_SUBJECT,
    addressedTo: path.mode === "auto" ? ADDRESSED_TO_HR : path.approvers[0].name,
    employeeSignature: signature,
    approver1Id: path.approvers[0]?._id || null,
    approver2Id: path.approvers[1]?._id || null,
    autoApproved: path.mode === "auto",
  };
  return { fields, auto: path.mode === "auto" };
}

export async function submitWfh(session, body) {
  const userId = session.user.id;
  const { fields, auto } = await prepareWfh(session, body);
  const state = submissionState("submitted", userId, auto, 1);
  const doc = await WfhRequest.create({ ...fields, userId, status: state.status, step1: state.step1, revision: 1, history: state.history });
  await notifyWfh(doc, "submitted", session);
  return doc.toObject();
}

/** Owner, `returned` only: same checks as submit; approvals cleared; revision + 1; back to step 1. */
export async function resubmitWfh(session, id, body) {
  const doc = await ownDoc(wfhKind, session, id);
  if (doc.status !== "returned") throw new LeaveError("ส่งใหม่ได้เฉพาะคำขอที่ถูกส่งกลับให้แก้ไข", 409);
  const { fields, auto } = await prepareWfh(session, body, { existing: doc });
  const revision = (doc.revision || 1) + 1;
  const state = submissionState("resubmitted", session.user.id, auto, revision);
  doc.set({ ...fields, status: state.status, step1: state.step1, step1Ack: null, hrStep: null, returnInfo: null, revision });
  doc.history.push(...state.history);
  await doc.save();
  await notifyWfh(doc, "submitted", session);
  return doc.toObject();
}

/** Owner, before final approval: → cancelled. */
export const withdrawWfh = (session, id, opts) => withdraw(wfhKind, session, id, opts);

/* ── the /dashboard/wfh page ────────────────────────────────── */

/** A row of "คำขอ WFH ของฉัน" / the history table. */
export function wfhRow(r) {
  return {
    _id: str(r._id),
    unit: r.unit,
    startDate: dateKeyOf(r.startDate),
    endDate: dateKeyOf(r.endDate),
    halfDayPeriod: r.halfDayPeriod || null,
    startTime: r.startTime || null,
    endTime: r.endTime || null,
    totalHours: r.totalHours || 0,
    reasonType: r.reasonType,
    reasonDetail: r.reasonDetail || "",
    status: r.status,
    revision: r.revision || 1,
  };
}

/** The full request for the read-only view / the returned form. */
function detailOf(r) {
  return {
    ...wfhRow(r),
    workAddress: r.workAddress || "",
    contactPhone: r.contactPhone || "",
    contactLine: r.contactLine || "",
    contactOther: r.contactOther || "",
    excludedDates: (r.excludedDates || []).map((x) => ({ date: dateKeyOf(x.date), reason: x.reason || "" })),
    addressedTo: r.addressedTo || "",
    autoApproved: !!r.autoApproved,
    step1: r.step1 ? { name: r.step1.name || "", decision: r.step1.decision || null, at: r.step1.at ? new Date(r.step1.at).toISOString() : null, auto: !!r.step1.auto } : null,
    hr: r.hrStep ? { name: r.hrStep.name || "", decision: r.hrStep.decision || null, at: r.hrStep.at ? new Date(r.hrStep.at).toISOString() : null } : null,
    returnInfo: r.returnInfo
      ? { step: r.returnInfo.step || 1, byName: r.returnInfo.byName || "", at: r.returnInfo.at ? new Date(r.returnInfo.at).toISOString() : null, reason: r.returnInfo.reason || "" }
      : null,
  };
}

/**
 * Everything /dashboard/wfh needs. `id` (?id=): one of the caller's own
 * requests — `returned` → the prefilled form to resend (`editing`); any
 * other status → a read-only view (`viewing`; withdraw while pending).
 * The address / phone prefill come from the caller's OWN employee record.
 */
export async function buildWfhContext(session, { id = null } = {}) {
  const emp = await getOwnEmployee(session, null);
  if (!emp) return { linked: false };
  const settings = await getLeaveSettings();
  const hoursPerDay = hoursPerDayOf(settings);

  let editing = null;
  let viewing = null;
  let notice = null;
  if (id) {
    const r = oid(id) ? await WfhRequest.findById(oid(id)).lean() : null;
    if (!r || str(r.employeeId) !== str(emp._id)) notice = "ไม่พบคำขอนี้";
    else if (r.status === "returned") editing = detailOf(r);
    else viewing = detailOf(r);
  }

  const year = Number(todayKey().slice(0, 4));
  const [dept, path, hrSigners, saved, mine, holidays] = await Promise.all([
    emp.departmentId ? Department.findById(emp.departmentId).select("name").lean() : null,
    approvalPathOf(emp),
    signerNames((settings.hrSigners || []).map(String)),
    getSignature(emp._id),
    WfhRequest.find({ employeeId: emp._id }).sort({ startDate: -1, createdAt: -1 }).limit(5).lean(),
    listHolidaysBetween(`${year - 1}-01-01`, `${year + 1}-12-31`),
  ]);

  return {
    linked: true,
    employee: {
      name: nameOf(emp),
      position: (emp.position || "").trim(),
      department: dept?.name || emp.department || "",
      phone: (emp.phone || "").trim(),
      address: (emp.address || "").trim(),
    },
    settings: { hoursPerDay, weeklyDaysOff: weeklyDaysOffOf(settings), halfDayMorning: settings.halfDayMorning, halfDayAfternoon: settings.halfDayAfternoon },
    holidays: holidays.map(({ date, name }) => ({ date, name })),
    approval: { mode: path.mode, approvers: path.approvers, hrSigners },
    profileSignature: saved?.png || null,
    mine: mine.map(wfhRow),
    editing,
    viewing,
    notice,
  };
}

/** ดูทั้งหมด: the caller's own requests in a Gregorian year (default: this year, Bangkok), plus the years that have any. */
export async function wfhHistory(session, year = null) {
  const emp = await getOwnEmployee(session, "_id");
  if (!emp) return { year: null, years: [], items: [] };
  const years = (await WfhRequest.aggregate([{ $match: { employeeId: emp._id } }, { $group: { _id: { $year: "$startDate" } } }, { $sort: { _id: -1 } }])).map((y) => y._id);
  const y = Number(year) || Number(todayKey().slice(0, 4));
  const items = await WfhRequest.find({ employeeId: emp._id, startDate: { $gte: new Date(Date.UTC(y, 0, 1)), $lt: new Date(Date.UTC(y + 1, 0, 1)) } })
    .sort({ startDate: -1, createdAt: -1 })
    .lean();
  return { year: y, years: years.includes(y) ? years : [y, ...years].sort((a, b) => b - a), items: items.map(wfhRow), hoursPerDay: hoursPerDayOf(await getLeaveSettings()) };
}
