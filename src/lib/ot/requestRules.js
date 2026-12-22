/**
 * OT REQUESTS (round 53) — permission to work OT on a weekend or holiday,
 * approved by the employee's OT approver. NOT the OT record (lib/ot/rules.js,
 * "OT ของฉัน"), which logs hours actually worked. Pure and browser-safe:
 * the ขอทำ OT form and lib/ot/requests.js (server) share these rules.
 */
import { isTime, minutesOf, parseDateKey, todayKey } from "../leave/countLeave.js";
import { OT_MAX_HOURS, OT_MIN_HOURS, OT_STEP_HOURS } from "./rules.js";

export const OT_REQUEST_STATUSES = ["pending_approval", "approved", "returned", "cancelled"];
/** One active request (pending / approved) per employee per date. */
export const OT_ACTIVE_STATUSES = ["pending_approval", "approved"];
/** The owner may edit (→ revision + 1, back to pending) while pending or returned. */
export const OT_EDITABLE_STATUSES = ["pending_approval", "returned"];
/** เปลี่ยนวัน: approved or pending. */
export const OT_CHANGEABLE_STATUSES = ["pending_approval", "approved"];
export const OT_CANCELLABLE_STATUSES = ["pending_approval", "returned", "approved"];

export const OT_WORK_MAX = 1000;
export const OT_CHANGE_REASON_MAX = 500;
export const OT_TIME_STEP_MINUTES = 30;

export const OT_STATUS_CHIPS = {
  pending_approval: { label: "รออนุมัติ", bg: "#FEF3C7", color: "#92400E" },
  approved: { label: "อนุมัติแล้ว", bg: "#DCFCE7", color: "#166534" },
  returned: { label: "ไม่อนุมัติ", bg: "#FEE2E2", color: "#B91C1C" },
  cancelled: { label: "ยกเลิกแล้ว", bg: "#EEF2F7", color: "#475569" },
};
export const BACKDATED_CHIP = { label: "ขอย้อนหลัง", bg: "#FEF3C7", color: "#92400E" };

/** "00:00", "00:30" … "23:30" — the เริ่ม / สิ้นสุด options. */
export const OT_TIME_OPTIONS = Array.from({ length: (24 * 60) / OT_TIME_STEP_MINUTES }, (_, i) => {
  const m = i * OT_TIME_STEP_MINUTES;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

/** Hours between two "HH:MM" (end after start, same day), or 0. */
export function spanHours(start, end) {
  if (!isTime(start) || !isTime(end)) return 0;
  const d = minutesOf(end) - minutesOf(start);
  return d > 0 ? d / 60 : 0;
}

/** The default hours for a time range: end − start, capped at OT_MAX_HOURS and rounded down to the step. */
export function defaultHours(start, end) {
  const span = Math.min(spanHours(start, end), OT_MAX_HOURS);
  return Math.floor(span / OT_STEP_HOURS) * OT_STEP_HOURS;
}

/** 0.5, 1 … min(12, end − start) — the จำนวนชั่วโมง options for a time range. */
export function hourOptions(start, end) {
  const max = defaultHours(start, end);
  const out = [];
  for (let h = OT_MIN_HOURS; h <= max + 1e-9; h += OT_STEP_HOURS) out.push(Math.round(h * 10) / 10);
  return out;
}

const isHourStep = (h) => Number.isFinite(h) && h >= OT_MIN_HOURS && h <= OT_MAX_HOURS && Math.abs(h / OT_STEP_HOURS - Math.round(h / OT_STEP_HOURS)) < 1e-9;

/** Is the date before today (Bangkok) — a back-dated request? */
export const isBackdated = (date, today = todayKey()) => !!date && date < today;

/**
 * Validates the time / hours / work part of a request (the day itself is
 * checked by otDayInfo). { date, startTime, endTime, hours, work }
 *   → { ok: true, value } or { ok: false, error, field } (Thai).
 */
export function validateOtRequestInput(body = {}) {
  const date = parseDateKey(String(body.date ?? ""));
  if (!date) return { ok: false, error: "กรุณาเลือกวันที่ขอทำ OT", field: "date" };
  const startTime = String(body.startTime ?? "");
  const endTime = String(body.endTime ?? "");
  if (!isTime(startTime) || !isTime(endTime)) return { ok: false, error: "กรุณาเลือกเวลาเริ่มและสิ้นสุด", field: "time" };
  const span = spanHours(startTime, endTime);
  if (!span) return { ok: false, error: "เวลาสิ้นสุดต้องหลังเวลาเริ่ม (ข้ามเที่ยงคืนไม่ได้)", field: "time" };
  const hours = Number(body.hours);
  if (!isHourStep(hours)) return { ok: false, error: `จำนวนชั่วโมงต้องอยู่ระหว่าง ${OT_MIN_HOURS}–${OT_MAX_HOURS} ชม. ทีละ ${OT_STEP_HOURS} ชม.`, field: "hours" };
  if (hours > span + 1e-9) return { ok: false, error: "จำนวนชั่วโมงต้องไม่เกินช่วงเวลาเริ่ม–สิ้นสุด", field: "hours" };
  const work = typeof body.work === "string" ? body.work.trim() : "";
  if (!work) return { ok: false, error: "กรุณาระบุงานที่จะทำ", field: "work" };
  if (work.length > OT_WORK_MAX) return { ok: false, error: `งานที่จะทำยาวเกิน ${OT_WORK_MAX} ตัวอักษร`, field: "work" };
  return { ok: true, value: { date, startTime, endTime, hours, work } };
}

/** "10:00–15:00" */
export const timeRangeText = (r) => (r?.startTime && r?.endTime ? `${r.startTime}–${r.endTime}` : "-");
