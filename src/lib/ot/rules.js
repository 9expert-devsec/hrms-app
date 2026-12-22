/**
 * OT records (round 45) — the pure rules, shared by the pages (browser) and
 * lib/ot/records.js (server). OT is a RECORD, not a request: an employee logs
 * it and it is done — no approval step, no email.
 *
 * Assumptions (round 45, each behind one constant / function):
 *   B1  OT_ALLOW_FUTURE = false — no OT for a future date; today and any
 *       past date are fine (otDateAllowed).
 *   B2  OT_MULTIPLE_PER_DAY = true — several entries on one day are fine.
 *   B3  canChangeOt() — the owner may edit / delete their own entries at any
 *       time; `ot_all` holders (HR, superadmin) may edit / delete any entry.
 */
import { MONTHS_TH } from "./format.js";
import { addDays, parseDateKey, todayKey } from "../leave/countLeave.js";

export const OT_MIN_HOURS = 0.5;
export const OT_MAX_HOURS = 12;
export const OT_STEP_HOURS = 0.5;
/** 0.5, 1, 1.5 … 12 — the จำนวนชั่วโมง options. */
export const OT_HOUR_OPTIONS = Array.from({ length: (OT_MAX_HOURS - OT_MIN_HOURS) / OT_STEP_HOURS + 1 }, (_, i) => OT_MIN_HOURS + i * OT_STEP_HOURS);
export const OT_MAX_TASKS = 30;
export const OT_MAX_TASK_LENGTH = 300;
/**
 * Round 49: the editor's plain-text counter limit — the most the existing
 * task rules allow (OT_MAX_TASKS × OT_MAX_TASK_LENGTH). Not a new rule: the
 * server checks the derived tasks against those two.
 */
export const OT_TEXT_MAX = OT_MAX_TASKS * OT_MAX_TASK_LENGTH;

/** Shown by the form before sending and by the server (validateOtInput). */
export const OT_TASKS_REQUIRED = "กรุณากรอกงานที่ทำอย่างน้อย 1 รายการ";

/** B1 */
export const OT_ALLOW_FUTURE = false;
/** B2 */
export const OT_MULTIPLE_PER_DAY = true;

/** B1: may OT be logged for this date key? */
export function otDateAllowed(key, today = todayKey()) {
  return !!parseDateKey(key) && (OT_ALLOW_FUTURE || key <= today);
}

/** B3: may this caller change (edit / delete) the entry? */
export function canChangeOt({ isOwner = false, ownerMaySelfServe = false, hasOtAll = false } = {}) {
  return hasOtAll || (isOwner && ownerMaySelfServe);
}

/** "งานที่ทำ": one task per line, trimmed, blank lines dropped. Accepts text or an array. */
export function parseTasks(input) {
  const lines = Array.isArray(input) ? input : String(input ?? "").split(/\r?\n/);
  return lines.map((s) => String(s ?? "").replace(/^\s*[•·\-*]\s*/, "").trim()).filter(Boolean);
}

/** A record's tasks; an old record (before round 45) shows its `reason` as one task. */
export function tasksOf(doc) {
  if (Array.isArray(doc?.tasks) && doc.tasks.length) return doc.tasks;
  const r = typeof doc?.reason === "string" ? doc.reason.trim() : "";
  return r ? [r] : [];
}

const isHourStep = (h) => Number.isFinite(h) && h >= OT_MIN_HOURS && h <= OT_MAX_HOURS && Math.abs(h / OT_STEP_HOURS - Math.round(h / OT_STEP_HOURS)) < 1e-9;

/**
 * Validates { date, hours, tasks } → { ok: true, value: { date, hours, tasks } }
 * or { ok: false, error } (Thai). `date` is a Bangkok "YYYY-MM-DD".
 */
export function validateOtInput(body = {}, { today = todayKey() } = {}) {
  const date = parseDateKey(String(body.date ?? ""));
  if (!date) return { ok: false, error: "กรุณาเลือกวันที่ทำ" };
  if (!otDateAllowed(date, today)) return { ok: false, error: "บันทึก OT ล่วงหน้าไม่ได้ — เลือกวันนี้หรือวันที่ผ่านมาแล้ว" };
  const hours = Number(body.hours);
  if (!isHourStep(hours)) return { ok: false, error: `จำนวนชั่วโมงต้องอยู่ระหว่าง ${OT_MIN_HOURS}–${OT_MAX_HOURS} ชม. ทีละ ${OT_STEP_HOURS} ชม.` };
  const tasks = parseTasks(body.tasks);
  if (!tasks.length) return { ok: false, error: OT_TASKS_REQUIRED };
  if (tasks.length > OT_MAX_TASKS) return { ok: false, error: `งานที่ทำได้ไม่เกิน ${OT_MAX_TASKS} รายการ` };
  if (tasks.some((t) => t.length > OT_MAX_TASK_LENGTH)) return { ok: false, error: `งานที่ทำแต่ละบรรทัดยาวได้ไม่เกิน ${OT_MAX_TASK_LENGTH} ตัวอักษร` };
  return { ok: true, value: { date, hours, tasks } };
}

/* ── months and ranges (Bangkok calendar) ─────────────────── */

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** "YYYY-MM" of today in Bangkok. */
export const currentMonth = (now = new Date()) => todayKey(now).slice(0, 7);

/** A valid "YYYY-MM", else the current month. */
export const readMonth = (m) => (MONTH_RE.test(String(m ?? "")) ? String(m) : currentMonth());

/** First and last date keys of a "YYYY-MM". */
export function monthRange(month) {
  const m = readMonth(month);
  const [y, mo] = m.split("-").map(Number);
  const next = mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, "0")}-01`;
  return { from: `${m}-01`, to: addDays(next, -1) };
}

/** "ธันวาคม 2569" */
export function monthLabel(month) {
  const [y, mo] = readMonth(month).split("-").map(Number);
  return `${MONTHS_TH[mo - 1]} ${y + 543}`;
}

/**
 * OT ทั้งหมด filters from URL params (or an object): { q, dept, emp, from,
 * to, view, wpage, hpage }. from / to default to the current month and are
 * swapped when reversed. Round 54: the weekday and holiday sections page
 * separately (wpage / hpage).
 */
export function readOtFilters(params) {
  const get = (k) => String((typeof params?.get === "function" ? params.get(k) : params?.[k]) ?? "");
  const month = monthRange(currentMonth());
  let from = parseDateKey(get("from")) || month.from;
  let to = parseDateKey(get("to")) || month.to;
  if (from > to) [from, to] = [to, from];
  const pageOf = (k) => Math.max(1, Number.parseInt(get(k), 10) || 1);
  return {
    q: get("q").trim(),
    dept: get("dept").trim(),
    emp: /^[0-9a-f]{24}$/i.test(get("emp")) ? get("emp") : "",
    from,
    to,
    view: get("view") === "summary" ? "summary" : "list",
    wpage: pageOf("wpage"),
    hpage: pageOf("hpage"),
  };
}
