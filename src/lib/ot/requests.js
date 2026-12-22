import "server-only";
import mongoose from "mongoose";
import OtWorkRequest from "@/models/OtWorkRequest";
import OTRecord from "@/lib/models/OTRequest";
import { getOwnEmployee } from "@/lib/rbac/scopeQueries";
import { getLeaveSettings, weeklyDaysOffOf } from "@/lib/leaveSettings";
import { dateKeyOf, keyToDate, todayKey } from "@/lib/leave/countLeave";
import { thaiDateShort } from "@/lib/leave/format";
import { LeaveError } from "@/lib/leave/errors";
import { approvalPathOf, listHolidaysBetween } from "@/lib/leave/requests";
import { iso, oid, ownDoc, revisionOf, str, submissionState } from "@/lib/approvalFlow/engine";
import { otKind } from "@/lib/ot/kind";
import { notifyOt } from "@/lib/ot/notify";
import { OT_APPROVER_STATES, OT_NO_APPROVER_MESSAGE, otApproverState, otApproversOfEmployee } from "@/lib/ot/approvers";
import { NOT_OT_DAY, dayReasonText, otDayInfo } from "@/lib/ot/days";
import {
  OT_ACTIVE_STATUSES,
  OT_CHANGEABLE_STATUSES,
  OT_CHANGE_REASON_MAX,
  OT_EDITABLE_STATUSES,
  OT_STATUS_CHIPS,
  isBackdated,
  validateOtRequestInput,
} from "@/lib/ot/requestRules";

/**
 * OT requests (round 53, ขอทำ OT): submit, edit, cancel, change day, and the
 * /dashboard/ot/request page. Every rule is checked here, on the server
 * (eligible day, times, hours, one active request per date, approvers);
 * approval runs on the shared engine with the OT kind (lib/ot/approval.js).
 * Callers must have called dbConnect().
 */

const FINAL = { finalAtStep1: true };
const RECORD_EXISTS = "มีบันทึก OT ของวันนี้ใน “OT ของฉัน” แล้ว — ลบรายการนั้นก่อน แล้วจึงยกเลิกหรือเปลี่ยนวันได้";

/** Is the day eligible? Returns its reason snapshot ("วันเสาร์" / "วันหยุด: …"), else throws 400. */
async function eligibleReason(date, settings) {
  const holidays = await listHolidaysBetween(date, date);
  const info = otDayInfo(date, { weeklyDaysOff: weeklyDaysOffOf(settings), holidays });
  if (!info.isHoliday) throw new LeaveError(NOT_OT_DAY, 400, "date");
  return dayReasonText(info.reason, info.kind);
}

/** One active request (pending / approved) per employee per date → 409 naming it. */
async function assertNoActive(employeeId, date, { excludeId = null, session = null } = {}) {
  const q = { employeeId, date: keyToDate(date), status: { $in: OT_ACTIVE_STATUSES } };
  if (excludeId) q._id = { $ne: oid(excludeId) };
  const dup = await OtWorkRequest.findOne(q).select("status").session(session).lean();
  if (dup) throw new LeaveError(`มีคำขอทำ OT วันที่ ${thaiDateShort(date)} อยู่แล้ว (${OT_STATUS_CHIPS[dup.status]?.label || dup.status})`, 409, "date");
}

/** An approved request whose day already has an OT record may not be cancelled or moved. */
async function assertNoRecord(doc) {
  if (doc.status === "approved" && (await OTRecord.exists({ employeeId: doc.employeeId, date: doc.date }))) throw new LeaveError(RECORD_EXISTS, 409);
}

/**
 * The approval path from the employee's OT approvers (lib/ot/approvers.js).
 * Round 58: an empty pair is "auto" only when HR set it (custom); someone
 * following leave with no leave approver gets mode "unset" (refused).
 */
export async function otApprovalPathOf(emp) {
  const pair = otApproversOfEmployee(emp);
  if (otApproverState(pair) === OT_APPROVER_STATES.UNSET) return { mode: "unset", approvers: [] };
  return approvalPathOf(emp, pair);
}

/** Checks a submitted form → the fields to store. `existing`: the request edited / replaced (left out of the duplicate check). */
async function prepareOt(session, body = {}, { existing = null, work = null } = {}) {
  const emp = await getOwnEmployee(session, null);
  if (!emp) throw new LeaveError("บัญชีนี้ยังไม่ได้ผูกกับข้อมูลพนักงาน", 403);
  const checked = validateOtRequestInput(work == null ? body : { ...body, work });
  if (!checked.ok) throw new LeaveError(checked.error, 400, checked.field);
  const { date, startTime, endTime, hours } = checked.value;
  const dayReason = await eligibleReason(date, await getLeaveSettings());
  await assertNoActive(emp._id, date, { excludeId: existing?._id });

  const path = await otApprovalPathOf(emp);
  if (path.mode === "missing") throw new LeaveError("ยังไม่ได้กำหนดผู้อนุมัติ — ติดต่อฝ่ายบุคคล", 400, "approvers");
  if (path.mode === "unset") throw new LeaveError(OT_NO_APPROVER_MESSAGE, 400, "approvers");

  return {
    emp,
    auto: path.mode === "auto",
    fields: {
      employeeId: emp._id,
      date: keyToDate(date),
      startTime,
      endTime,
      hours,
      work: checked.value.work,
      dayReason,
      backdated: isBackdated(date),
      approver1Id: path.approvers[0]?._id ? oid(path.approvers[0]._id) : null,
      approver2Id: path.approvers[1]?._id ? oid(path.approvers[1]._id) : null,
      autoApproved: path.mode === "auto",
    },
  };
}

export async function submitOtRequest(session, body) {
  const userId = session.user.id;
  const { fields, auto } = await prepareOt(session, body);
  const state = submissionState("submitted", userId, auto, 1, FINAL);
  const doc = await OtWorkRequest.create({ ...fields, userId, status: state.status, step1: state.step1, revision: 1, history: state.history });
  await notifyOt(doc, "submitted", session);
  return doc.toObject();
}

/** Owner, pending or returned: same checks as submit; revision + 1; back to pending (step 1 cleared). */
export async function editOtRequest(session, id, body = {}) {
  const doc = await ownDoc(otKind, session, id);
  if (!OT_EDITABLE_STATUSES.includes(doc.status)) throw new LeaveError("แก้ไขได้เฉพาะคำขอที่รออนุมัติหรือไม่อนุมัติ", 409);
  const seen = revisionOf(body) ?? (doc.revision || 1);
  const { fields, auto } = await prepareOt(session, body, { existing: doc });
  const revision = seen + 1;
  const state = submissionState("resubmitted", session.user.id, auto, revision, FINAL);
  const next = await OtWorkRequest.findOneAndUpdate(
    { _id: doc._id, employeeId: doc.employeeId, status: { $in: OT_EDITABLE_STATUSES }, revision: seen },
    { $set: { ...fields, status: state.status, step1: state.step1, step1Ack: null, hrStep: null, returnInfo: null, revision }, $push: { history: { $each: state.history } } },
    { new: true }
  );
  if (!next) throw new LeaveError(otKind.msg.alreadyActed, 409);
  await notifyOt(next, "submitted", session);
  return next.toObject();
}

/**
 * Owner cancels. Pending / returned → cancelled (no email). Approved →
 * cancelled directly, no approval needed; the approver who approved gets an
 * email — refused while an OT record exists on that day.
 */
export async function cancelOtRequest(session, id, body = {}) {
  const doc = await ownDoc(otKind, session, id);
  const at = new Date();
  const note = String(body?.note || "").trim().slice(0, 500);
  if (doc.status === "approved") {
    await assertNoRecord(doc);
    const next = await OtWorkRequest.findOneAndUpdate(
      { _id: doc._id, status: "approved" },
      { $set: { status: "cancelled", cancelledAt: at }, $push: { history: { action: "cancelled", byUserId: oid(session.user.id), at, note, revision: doc.revision || 1 } } },
      { new: true }
    );
    if (!next) throw new LeaveError(otKind.msg.alreadyActed, 409);
    await notifyOt(next, "cancelled", session);
    return next.toObject();
  }
  if (!OT_EDITABLE_STATUSES.includes(doc.status)) throw new LeaveError("คำขอนี้ถูกยกเลิกแล้ว", 409);
  const next = await OtWorkRequest.findOneAndUpdate(
    { _id: doc._id, status: doc.status, revision: doc.revision || 1 },
    { $set: { status: "cancelled", withdrawnAt: at }, $push: { history: { action: "withdrawn", byUserId: oid(session.user.id), at, note, revision: doc.revision || 1 } } },
    { new: true }
  );
  if (!next) throw new LeaveError(otKind.msg.alreadyActed, 409);
  return next.toObject();
}

/**
 * เปลี่ยนวัน (approved or pending): in ONE transaction, create the new pending
 * request (replacesId, changeReason; งานที่จะทำ carried over) and cancel the
 * old one (replacedById). Any failure → nothing changes. The approvers get
 * one email about the new request, naming the day it replaces.
 */
export async function changeOtRequestDay(session, id, body = {}) {
  const doc = await ownDoc(otKind, session, id);
  if (!OT_CHANGEABLE_STATUSES.includes(doc.status)) throw new LeaveError("เปลี่ยนวันได้เฉพาะคำขอที่รออนุมัติหรืออนุมัติแล้ว", 409);
  const reason = String(body.reason || "").trim();
  if (!reason) throw new LeaveError("กรุณาระบุเหตุผลที่เปลี่ยน", 400, "reason");
  if (reason.length > OT_CHANGE_REASON_MAX) throw new LeaveError(`เหตุผลยาวเกิน ${OT_CHANGE_REASON_MAX} ตัวอักษร`, 400, "reason");
  const seen = revisionOf(body) ?? (doc.revision || 1);
  await assertNoRecord(doc);
  const { fields, auto } = await prepareOt(session, body, { existing: doc, work: doc.work });
  const userId = session.user.id;
  const state = submissionState("submitted", userId, auto, 1, FINAL);

  let created = null;
  const tx = await mongoose.startSession();
  try {
    await tx.withTransaction(async () => {
      created = null;
      await assertNoActive(doc.employeeId, dateKeyOf(fields.date), { excludeId: doc._id, session: tx });
      [created] = await OtWorkRequest.create(
        [{ ...fields, userId, status: state.status, step1: state.step1, revision: 1, history: state.history, replacesId: doc._id, changeReason: reason }],
        { session: tx }
      );
      const at = new Date();
      const old = await OtWorkRequest.updateOne(
        { _id: doc._id, status: doc.status, revision: seen },
        {
          $set: { status: "cancelled", replacedById: created._id, ...(doc.status === "approved" ? { cancelledAt: at } : { withdrawnAt: at }) },
          $push: { history: { action: "replaced", byUserId: oid(userId), at, note: reason, revision: seen } },
        },
        { session: tx }
      );
      if (!old.modifiedCount) throw new LeaveError(otKind.msg.alreadyActed, 409);
    });
  } finally {
    await tx.endSession();
  }
  await notifyOt(created, "submitted", session);
  return { request: created.toObject(), replaced: { _id: str(doc._id) } };
}

/* ── the ขอทำ OT page ───────────────────────────────────────── */

const monthRange = (key) => {
  const [y, m] = key.split("-").map(Number);
  return { from: new Date(Date.UTC(y, m - 1, 1)), to: new Date(Date.UTC(y, m, 1)) };
};

/** A row of the caller's own requests. `links`: id → date key, for "ขอใหม่แทน …" / "เปลี่ยนไป …". */
export function otRequestRow(r, links = new Map(), loggedDates = null, today = todayKey()) {
  const date = dateKeyOf(r.date);
  // Round 54: an approved request whose day already has an OT record is "ลง OT แล้ว"; one for today
  // or earlier without a record can be logged (บันทึกลง OT). loggedDates null = not looked up.
  const logged = r.status === "approved" && !!loggedDates?.has(date);
  return {
    _id: str(r._id),
    date: dateKeyOf(r.date),
    dayReason: r.dayReason || "",
    startTime: r.startTime,
    endTime: r.endTime,
    hours: r.hours,
    work: r.work || "",
    status: r.status,
    revision: r.revision || 1,
    backdated: !!r.backdated,
    autoApproved: !!r.autoApproved,
    approverName: r.status === "approved" ? r.step1?.name || "" : "",
    returnInfo: r.status === "returned" && r.returnInfo ? { byName: r.returnInfo.byName || "", reason: r.returnInfo.reason || "", at: iso(r.returnInfo.at) } : null,
    replaces: r.replacesId ? { _id: str(r.replacesId), date: links.get(str(r.replacesId)) || null } : null,
    replacedBy: r.replacedById ? { _id: str(r.replacedById), date: links.get(str(r.replacedById)) || null } : null,
    changeReason: r.changeReason || "",
    logged,
    canLog: r.status === "approved" && !!loggedDates && !logged && date <= today,
  };
}

/** Everything /dashboard/ot/request needs: the caller's requests, stats, calendar data and approvers. */
export async function buildOtRequestContext(session) {
  const emp = await getOwnEmployee(session, null);
  if (!emp) return { linked: false };
  const settings = await getLeaveSettings();
  const today = todayKey();
  const year = Number(today.slice(0, 4));
  const { from, to } = monthRange(today);
  const [path, mine, holidays] = await Promise.all([
    otApprovalPathOf(emp),
    OtWorkRequest.find({ employeeId: emp._id }).sort({ date: -1, createdAt: -1 }).limit(300).lean(),
    listHolidaysBetween(`${year - 2}-01-01`, `${year + 1}-12-31`),
  ]);
  const links = new Map(mine.map((r) => [str(r._id), dateKeyOf(r.date)]));
  const missing = mine.flatMap((r) => [r.replacesId, r.replacedById]).filter((x) => x && !links.has(str(x)));
  if (missing.length) for (const r of await OtWorkRequest.find({ _id: { $in: missing } }).select("date").lean()) links.set(str(r._id), dateKeyOf(r.date));
  // Round 54: the OT records on the approved requests' days, in one query.
  const approvedDates = mine.filter((r) => r.status === "approved").map((r) => r.date);
  const loggedDates = new Set(
    approvedDates.length ? (await OTRecord.find({ employeeId: emp._id, date: { $in: approvedDates } }).select("date").lean()).map((d) => dateKeyOf(d.date)) : []
  );
  const approvedThisMonth = mine.filter((r) => r.status === "approved" && r.date >= from && r.date < to);
  return {
    linked: true,
    today,
    weeklyDaysOff: weeklyDaysOffOf(settings),
    holidays: holidays.map(({ date, name }) => ({ date, name })),
    approval: { mode: path.mode, approvers: path.approvers.map((a) => ({ _id: a._id, name: a.name })) },
    stats: {
      pending: mine.filter((r) => r.status === "pending_approval").length,
      approvedCount: approvedThisMonth.length,
      approvedHours: approvedThisMonth.reduce((s, r) => s + (r.hours || 0), 0),
      month: today.slice(0, 7),
    },
    items: mine.map((r) => otRequestRow(r, links, loggedDates, today)),
  };
}
