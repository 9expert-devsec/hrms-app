/**
 * Off-site work (ทำงานนอกสถานที่) — pure rules shared by the request form
 * (browser) and lib/offsite.js (server). No server imports.
 */
import { readPeriod } from "./period.js";

export const OFFSITE_STATUSES = ["draft", "inviting", "members_ready", "in_approval", "returned", "approved", "cancelled"];
export const MEMBER_STATUSES = ["invited", "accepted", "declined"];
export const APPROVAL_STATUSES = ["waiting", "pending", "approved", "rejected", "needs_reconfirm", "needs_resign"];
// Step 1 is signed by the team leader. `creator` is legacy (requests whose
// step 1 the creator signed before OS-4): read and printed, never written.
export const APPROVAL_ROLES = ["leader", "creator", "accounting_head", "hr_head"];
export const TRAVEL_MODES = ["self_from_company", "company_van", "from_lodging"];
export const ALLOWANCE_OPTIONS = ["per_person", "per_person_plus_travel", "travel_actual", "no_allowance"];

export const MAX_MEMBERS = 30; // creator / leader included; page 1 of the form holds 10, the continuation sheet the rest
export const MIN_MEMBERS = 1;
export const TOO_MANY_MEMBERS_MESSAGE = `เพิ่มสมาชิกได้สูงสุด ${MAX_MEMBERS} คน`;

/** Department codes whose heads sign steps 2 and 3. */
export const ACCOUNTING_DEPT_CODE = "AC";
export const HR_DEPT_CODE = "HR";
/** Department (code) whose head signs each approval step — the off-site head resolver's map. */
export const OFFSITE_STEP_DEPT_CODES = { 2: ACCOUNTING_DEPT_CODE, 3: HR_DEPT_CODE };

export const STATUS_LABELS = {
  draft: "ฉบับร่าง",
  inviting: "รอสมาชิกตอบรับ",
  members_ready: "สมาชิกตอบรับครบ",
  in_approval: "อยู่ระหว่างอนุมัติ",
  returned: "ส่งกลับให้แก้ไข",
  approved: "อนุมัติแล้ว",
  cancelled: "ยกเลิกแล้ว",
};

export const MEMBER_STATUS_LABELS = { invited: "รอตอบรับ", accepted: "ยอมรับแล้ว", declined: "ปฏิเสธ" };

export const TRAVEL_MODE_LABELS = {
  self_from_company: "เดินทางเองจากบริษัท",
  company_van: "รถตู้บริษัท",
  from_lodging: "เดินทางจากที่พัก",
};

export const APPROVAL_ROLE_LABELS = {
  leader: "หัวหน้าทีม",
  creator: "ผู้สร้างคำขอ",
  accounting_head: "หัวหน้าฝ่ายบัญชี",
  hr_head: "หัวหน้าฝ่ายบุคคล",
};

/** Form field labels (ErrorSummary `labels`). */
export const OFFSITE_FIELD_LABELS = {
  jobName: "ชื่องาน",
  workDate: "วันที่ปฏิบัติงาน",
  startTime: "เวลาเริ่ม",
  endTime: "เวลาสิ้นสุด",
  description: "รายละเอียดงาน",
  placeName: "สถานที่",
  address: "ที่อยู่สถานที่",
  travelMode: "การเดินทาง",
  members: "สมาชิก",
  leader: "หัวหน้าทีม",
  note: "หมายเหตุ",
};

export const REQUIRED_FIELDS = ["jobName", "workDate", "startTime", "endTime", "description", "placeName", "address", "travelMode", "members", "leader"];

const LIMITS = { jobName: 200, description: 2000, placeName: 200, address: 500, note: 1000, duty: 200 };

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const clean = (v) => (typeof v === "string" ? v.trim() : "");

/** "YYYY-MM-DD" → Date at UTC midnight, or null. */
export function parseWorkDate(value) {
  const s = clean(value);
  if (!DATE_RE.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  return isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
}

/** Date (UTC midnight) → "YYYY-MM-DD", or "". */
export function workDateInput(value) {
  if (!value) return "";
  const d = new Date(value);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

/** Work date in Thai ("20 ต.ค. 2569"). */
export function formatWorkDateTh(value) {
  if (!value) return "-";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("th-TH", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" });
}

export const THAI_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

/** Work date → { day, month (Thai name), yearBE } for "ในวันที่ … เดือน … พ.ศ. …". */
export function workDateParts(value) {
  const d = value ? new Date(value) : null;
  if (!d || isNaN(d.getTime())) return { day: "", month: "", yearBE: "" };
  return { day: d.getUTCDate(), month: THAI_MONTHS[d.getUTCMonth()], yearBE: d.getUTCFullYear() + 543 };
}

/** Timestamp → "19 ตุลาคม 2569" (Asia/Bangkok, Buddhist year). */
export function formatDateLongTh(value) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "";
  const [y, m, day] = d.toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" }).split("-").map(Number);
  return `${day} ${THAI_MONTHS[m - 1]} ${y + 543}`;
}

/** Timestamp in Thai with time (Asia/Bangkok). */
export function formatDateTimeTh(value) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const hasDuplicates = (ids) => new Set(ids).size !== ids.length;

const travelList = (value) => (Array.isArray(value) ? value : value ? [value] : []);

/**
 * `travelMode` as a clean list: an array of TRAVEL_MODES, or a single string
 * on requests saved before it became multi-select (never migrated). Known
 * values only, de-duplicated, in TRAVEL_MODES order. Every reader goes through
 * this.
 */
export function normalizeTravelModes(value) {
  const chosen = new Set(travelList(value));
  return TRAVEL_MODES.filter((m) => chosen.has(m));
}

/** The chosen travel options as text ("รถตู้บริษัท, เดินทางจากที่พัก"). */
export function travelModesText(value) {
  return normalizeTravelModes(value)
    .map((m) => TRAVEL_MODE_LABELS[m])
    .join(", ");
}

/**
 * Validate the form input. `input.members` = [{ employee, duty }]; it must
 * include the creator (`creatorId`), who is always a member.
 * Returns { errors: { field: message }, memberErrors: { index: message } }.
 */
export function validateOffsiteInput(input = {}, { creatorId = null } = {}) {
  const errors = {};
  const memberErrors = {};
  for (const key of ["jobName", "description", "placeName", "address"]) {
    if (!clean(input[key])) errors[key] = `กรุณากรอก${OFFSITE_FIELD_LABELS[key]}`;
  }
  for (const [key, max] of Object.entries(LIMITS)) {
    if (key !== "duty" && clean(input[key]).length > max) errors[key] = `${OFFSITE_FIELD_LABELS[key]}ยาวเกิน ${max} ตัวอักษร`;
  }
  if (!clean(input.workDate)) errors.workDate = "กรุณาเลือกวันที่ปฏิบัติงาน";
  else if (!parseWorkDate(input.workDate)) errors.workDate = "วันที่ไม่ถูกต้อง";

  const start = clean(input.startTime);
  const end = clean(input.endTime);
  if (!start) errors.startTime = "กรุณากรอกเวลาเริ่ม";
  else if (!TIME_RE.test(start)) errors.startTime = "เวลาต้องเป็นรูปแบบ HH:mm";
  if (!end) errors.endTime = "กรุณากรอกเวลาสิ้นสุด";
  else if (!TIME_RE.test(end)) errors.endTime = "เวลาต้องเป็นรูปแบบ HH:mm";
  else if (TIME_RE.test(start) && end <= start) errors.endTime = "เวลาสิ้นสุดต้องหลังเวลาเริ่ม";

  const travel = travelList(input.travelMode);
  if (!travel.length) errors.travelMode = "กรุณาเลือกการเดินทาง";
  else if (travel.some((m) => !TRAVEL_MODES.includes(m))) errors.travelMode = "การเดินทางไม่ถูกต้อง";

  const members = Array.isArray(input.members) ? input.members : [];
  const ids = members.map((m) => String(m?.employee || "")).filter(Boolean);
  const unique = new Set(ids);
  if (hasDuplicates(ids)) errors.members = "มีสมาชิกซ้ำกัน";
  else if (creatorId && !unique.has(String(creatorId))) errors.members = "ผู้สร้างคำขอต้องอยู่ในรายชื่อสมาชิก";
  else if (unique.size < MIN_MEMBERS) errors.members = "กรุณาเลือกสมาชิกอย่างน้อย 1 คน";
  else if (unique.size > MAX_MEMBERS) errors.members = TOO_MANY_MEMBERS_MESSAGE;
  members.forEach((m, i) => {
    const duty = clean(m?.duty);
    if (!m?.employee) memberErrors[i] = "กรุณาเลือกพนักงาน";
    else if (!duty) memberErrors[i] = "กรุณากรอกหน้าที่";
    else if (duty.length > LIMITS.duty) memberErrors[i] = `หน้าที่ยาวเกิน ${LIMITS.duty} ตัวอักษร`;
  });
  if (Object.keys(memberErrors).length && !errors.members) errors.members = "กรุณากรอกหน้าที่ของสมาชิกทุกคน";

  const leader = String(input.leader || "");
  if (!leader) errors.leader = "กรุณาเลือกหัวหน้าทีม";
  else if (!unique.has(leader)) errors.leader = "หัวหน้าทีมต้องเป็นหนึ่งในสมาชิก";

  return { errors, memberErrors };
}

/**
 * The job details members agree to; a change re-invites everyone on resend.
 * Travel is too, but it is compared through the return snapshot (lib/offsite.js
 * sendInvitations): `sentDetailsKey` is stored, so adding it here would make
 * every request sent before now look changed.
 */
export function detailsKey(r) {
  return JSON.stringify([
    clean(r?.jobName),
    workDateInput(r?.workDate),
    clean(r?.startTime),
    clean(r?.endTime),
    clean(r?.placeName),
    clean(r?.address),
  ]);
}

export const PROGRESS_STEPS = ["สมาชิกตอบรับ", "หัวหน้าทีมเซ็น", "บัญชี", "HR", "อนุมัติแล้ว"];

/** Approval statuses in which a step is the one being acted on. */
export const ACTIVE_APPROVAL_STATUSES = ["pending", "needs_reconfirm"];

/**
 * The change-check version of one request (GET /api/offsite/[id]/version):
 * every write bumps updatedAt, so anything visible on the page changes it.
 * Client and server build it here so a loaded request and a poll compare equal.
 */
export function offsiteVersion(r) {
  return r?.updatedAt ? `${new Date(r.updatedAt).toISOString()}|${r.status}` : "";
}

/** Thrown back (409, `stale: true`) when an action no longer fits the request as it is now. */
export const OFFSITE_STALE_MESSAGE = "สถานะเอกสารเปลี่ยนไปแล้ว กรุณาโหลดข้อมูลล่าสุด";

/** The step (2 or 3) waiting for its approver while in_approval, or null. */
export function activeStepOf(r) {
  if (r?.status !== "in_approval") return null;
  const a = (r.approvals || []).find((x) => x.step >= 2 && ACTIVE_APPROVAL_STATUSES.includes(x.status));
  return a ? a.step : null;
}

/**
 * Progress-bar position (index into PROGRESS_STEPS) for a request:
 * draft / inviting → 0, members_ready → 1, in_approval → the active step
 * (2 or 3), approved → 4, returned → the step that rejected (0 for a member
 * decline). A cancelled request reports where it stopped, with `cancelled`.
 */
export function progressOf(r) {
  const approvals = Array.isArray(r?.approvals) ? r.approvals : [];
  const byStep = (n) => approvals.find((a) => a.step === n);
  const firstOpen = () => {
    if (byStep(1)?.status !== "approved") return 0;
    if (byStep(2)?.status !== "approved") return 2;
    if (byStep(3)?.status !== "approved") return 3;
    return 4;
  };
  const position = (() => {
    switch (r?.status) {
      case "approved":
        return 4;
      case "members_ready":
        return 1;
      case "draft":
      case "inviting":
        return 0;
      case "returned": {
        const rejected = approvals.find((a) => a.status === "rejected");
        return rejected ? rejected.step : 0;
      }
      default:
        return firstOpen();
    }
  })();
  return { position, cancelled: r?.status === "cancelled", done: r?.status === "approved" };
}

/** Who the request is waiting for, per approval step (detail-page history and progress captions). */
export const STEP_WAITING_LABELS = {
  step1_pending: "รอหัวหน้าทีมลงนาม",
  step1_reconfirm_pending: "รอหัวหน้าทีมยืนยันอีกครั้ง",
  step2_pending: "รอหัวหน้าฝ่ายบัญชีลงนาม",
  step3_pending: "รอหัวหน้าฝ่ายบุคคลลงนาม",
  step2_reconfirm_pending: "รอหัวหน้าฝ่ายบัญชียืนยันอีกครั้ง",
  step3_reconfirm_pending: "รอหัวหน้าฝ่ายบุคคลยืนยันอีกครั้ง",
};

/**
 * One-line progress caption: "ขั้นที่ 3/5 · รอหัวหน้าฝ่ายบัญชีลงนาม". Same
 * position as progressOf (and so OffsiteProgress); the text says who it
 * waits for — members (with the accepted count), a step's approver, or the
 * request's own status (returned / approved / cancelled).
 */
export function progressCaption(r) {
  const { position } = progressOf(r);
  const step = (n) => (r?.approvals || []).find((a) => a.step === n);
  const members = Array.isArray(r?.members) ? r.members : [];
  let text;
  if (r?.status === "draft") text = STATUS_LABELS.draft;
  else if (r?.status === "inviting") text = `${STATUS_LABELS.inviting} ${members.filter((m) => m.status === "accepted").length}/${members.length} คน`;
  else if (["returned", "approved", "cancelled"].includes(r?.status)) text = STATUS_LABELS[r.status];
  else if (r?.status === "members_ready" || position <= 1)
    text = step(1)?.status === "needs_reconfirm" ? STEP_WAITING_LABELS.step1_reconfirm_pending : STEP_WAITING_LABELS.step1_pending;
  else {
    const reconfirm = step(position)?.status === "needs_reconfirm";
    text = STEP_WAITING_LABELS[`step${position}_${reconfirm ? "reconfirm_" : ""}pending`] || STATUS_LABELS[r.status];
  }
  return `ขั้นที่ ${position + 1}/${PROGRESS_STEPS.length} · ${text}`;
}

/** What a step asks of its approver after a return. */
export const APPROVAL_ASK_LABELS = {
  needs_resign: "เซ็นใหม่",
  needs_reconfirm: "ตรวจสอบและยืนยันอีกครั้ง",
};

export const SELF_APPROVAL_LABEL = "อนุมัติคำขอที่ตนเองอยู่ในกลุ่ม";

/* ── HR section "สำหรับฝ่ายบุคคล" (step 3) ──────────────────────── */

export const DEFAULT_ALLOWANCE_PER_PERSON = 500; // company policy

/** Display order = ALLOWANCE_OPTIONS. `…` is where the amount goes. */
export const ALLOWANCE_OPTION_LABELS = {
  per_person: "เบี้ยเลี้ยง … บาท/ท่าน",
  per_person_plus_travel: "เบี้ยเลี้ยง … บาท/ท่าน และค่าเดินทางตามจริง (กรณีไปทำงานมากกว่า 1 ที่)",
  travel_actual: "ค่าเดินทางตามจริง",
  no_allowance: "ไม่เบิกเบี้ยเลี้ยง",
};

/** Options that pay a per-person allowance (amount shown and required). */
export function allowanceNeedsAmount(option) {
  return option === "per_person" || option === "per_person_plus_travel";
}

/** Validate the HR section. Returns { field: message } (empty = valid). */
export function validateHrSummary(input = {}) {
  const errors = {};
  if (!ALLOWANCE_OPTIONS.includes(input.allowanceOption)) {
    errors.allowanceOption = "กรุณาเลือกรายการเบี้ยเลี้ยง";
    return errors;
  }
  if (allowanceNeedsAmount(input.allowanceOption)) {
    const n = Number(input.amountPerPerson);
    if (input.amountPerPerson === "" || input.amountPerPerson == null) errors.amountPerPerson = "กรุณากรอกจำนวนเงินต่อท่าน";
    else if (!Number.isInteger(n) || n <= 0) errors.amountPerPerson = "จำนวนเงินต้องเป็นจำนวนเต็มบวก";
    else if (n > 100000) errors.amountPerPerson = "จำนวนเงินสูงเกินไป";
  }
  if (clean(input.note).length > 1000) errors.note = "หมายเหตุยาวเกิน 1000 ตัวอักษร";
  return errors;
}

/** "รวม N ท่าน × X บาท = Y บาท" parts, or null when the option pays no allowance. */
export function allowanceTotal(hrSummary, memberCount) {
  if (!allowanceNeedsAmount(hrSummary?.allowanceOption)) return null;
  const amount = Number(hrSummary.amountPerPerson);
  if (!Number.isInteger(amount) || amount <= 0) return null;
  return { count: memberCount, amount, total: memberCount * amount };
}

export function formatBaht(n) {
  return Number(n).toLocaleString("th-TH");
}

/** Labels for the "สิ่งที่เปลี่ยนจากครั้งก่อน" list. */
export const CHANGE_FIELD_LABELS = {
  ...OFFSITE_FIELD_LABELS,
  duties: "หน้าที่ของสมาชิก",
};

/**
 * "สิ่งที่เปลี่ยนจากครั้งก่อน" as text lines (detail page and email). A leader
 * change is listed with names; summaries from before OS-4 carry it as the
 * plain "leader" field instead. An amend diff (diffAmend) also carries
 * `details` { field: { from, to } } (display text): those fields read
 * "วันที่ปฏิบัติงาน: 10 ธ.ค. 2569 → 12 ธ.ค. 2569"; without it the wording is
 * unchanged ("แก้ไขวันที่ปฏิบัติงาน").
 */
export function changeSummaryLines(s) {
  if (!s) return [];
  const leaderChange = s.leaderChange?.to ? `เปลี่ยนหัวหน้าทีม: ${s.leaderChange.from || "-"} → ${s.leaderChange.to}` : null;
  const fieldLine = (f) => {
    const d = s.details?.[f];
    const label = CHANGE_FIELD_LABELS[f] || f;
    return d && d.from != null && d.to != null ? `${label}: ${d.from || "-"} → ${d.to || "-"}` : `แก้ไข${label}`;
  };
  return [
    ...(s.fields || []).filter((f) => !(leaderChange && f === "leader")).map(fieldLine),
    ...(leaderChange ? [leaderChange] : []),
    ...(s.membersAdded || []).map((n) => `เพิ่มสมาชิก: ${n}`),
    ...(s.membersRemoved || []).map((n) => `นำสมาชิกออก: ${n}`),
  ];
}

/* ── amend a sent request (round 46) ──────────────────────────────
 *
 * Draft and returned requests keep the edit / resend flow (C0). Every other
 * live status may be amended by the creator, HR (offsite_hr) or superadmin:
 *   details only (C1, C5) → applied in place, signatures and status kept;
 *   member set or leader changed → new members invited, all approval steps
 *   sign again in order (lib/offsite.js amendRequest).
 */

/** C0: statuses the amend flow handles. Draft / returned use the old edit + resend; cancelled is final. */
export const AMEND_STATUSES = ["inviting", "members_ready", "in_approval", "approved"];

/** C1: "details" — editable without re-signing. Members, duties and the leader are not here (duties: C5). */
export const AMEND_DETAIL_FIELDS = ["jobName", "workDate", "startTime", "endTime", "placeName", "address", "travelMode", "description", "note"];

/** A stale amend (someone saved first). */
export const AMEND_STALE_MESSAGE = "คำขอนี้ถูกแก้ไขไปแล้ว กรุณาโหลดใหม่";

export const AMEND_REASON_MAX = 500;

/** Who may amend: the creator, HR (offsite_hr), superadmin — and only in AMEND_STATUSES. */
export function canAmendRequest({ status, isCreator = false, isHr = false, isSuperadmin = false } = {}) {
  return AMEND_STATUSES.includes(status) && (isCreator || isHr || isSuperadmin);
}

/** A detail field as comparable text (dates "YYYY-MM-DD", travel as its sorted list). */
function amendComparable(field, value) {
  if (field === "workDate") return workDateInput(value) || clean(value);
  if (field === "travelMode") return normalizeTravelModes(value).join(",");
  return clean(value);
}

/** A detail value as shown in "เดิม: …" and the change lines; null for long text (description, note, address). */
export function amendValueText(field, value) {
  if (field === "workDate") {
    const d = parseWorkDate(workDateInput(value) || clean(value));
    return d ? formatWorkDateTh(d) : "-";
  }
  if (field === "travelMode") return travelModesText(value) || "-";
  if (field === "description" || field === "note" || field === "address") return null;
  return clean(value) || "-";
}

/**
 * What an amend changes. `before` / `after`: { …AMEND_DETAIL_FIELDS, leader,
 * members: [{ employee, duty, name }] }. Returns the ChangeSummary shape
 * (fields, membersAdded / membersRemoved as names, memberSetChanged,
 * leaderChange) plus `details` (from → to text), `addedIds`, `removedIds`
 * and `changed`. A duty change alone is a details change (C5, field "duties").
 */
export function diffAmend(before = {}, after = {}) {
  const fields = AMEND_DETAIL_FIELDS.filter((f) => amendComparable(f, before[f]) !== amendComparable(f, after[f]));
  const details = {};
  for (const f of fields) {
    const from = amendValueText(f, before[f]);
    const to = amendValueText(f, after[f]);
    if (from != null && to != null) details[f] = { from, to };
  }
  const id = (m) => String(m?.employee || "");
  const was = new Map((before.members || []).map((m) => [id(m), m]));
  const now = new Map((after.members || []).map((m) => [id(m), m]));
  const added = (after.members || []).filter((m) => !was.has(id(m)));
  const removed = (before.members || []).filter((m) => !now.has(id(m)));
  if ((after.members || []).some((m) => was.has(id(m)) && clean(was.get(id(m)).duty) !== clean(m.duty))) fields.push("duties");
  const nameIn = (map, key) => map.get(key)?.name || "";
  const leaderChange =
    String(before.leader || "") !== String(after.leader || "")
      ? { from: nameIn(was, String(before.leader || "")), to: nameIn(now, String(after.leader || "")) }
      : undefined;
  const memberSetChanged = added.length > 0 || removed.length > 0;
  return {
    fields,
    details,
    membersAdded: added.map((m) => m.name || ""),
    membersRemoved: removed.map((m) => m.name || ""),
    addedIds: added.map(id),
    removedIds: removed.map(id),
    memberSetChanged,
    leaderChange,
    changed: fields.length > 0 || memberSetChanged || !!leaderChange,
  };
}

/** §2: adding / removing / replacing a member, or a new leader, makes every approver sign again. */
export const amendNeedsResign = (diff) => !!diff && (diff.memberSetChanged || !!diff.leaderChange);

/** C4: "เหตุผลการแก้ไข" is required when members change, optional otherwise. */
export const amendReasonRequired = (diff) => amendNeedsResign(diff);

/* ── คำขอทำงานนอกสถานที่ทั้งหมด (round 55) ─────────────────────── */

/** สถานะ options of the HR list: every status but draft (drafts are never listed). */
export const ALL_LIST_STATUSES = OFFSITE_STATUSES.filter((s) => s !== "draft");

/**
 * Filters of the HR list from the URL (or an object) — the page, the API and
 * the export all read them with this: { status, department, q, page, period }.
 * period: lib/period.js, matched against workDate; default ทั้งหมด (what the
 * page showed before round 55).
 */
export function readOffsiteAllFilters(params) {
  const get = (k) => String((typeof params?.get === "function" ? params.get(k) : params?.[k]) ?? "").trim();
  return {
    status: ALL_LIST_STATUSES.includes(get("status")) ? get("status") : "",
    department: get("department").slice(0, 200),
    q: get("q").slice(0, 200),
    page: Math.max(1, Number.parseInt(get("page"), 10) || 1),
    period: readPeriod(params, { defaultType: "all" }),
  };
}

/** The non-period filters as URL params (only what is set). */
export function offsiteAllParams(f) {
  const out = {};
  for (const k of ["status", "department", "q"]) if (f[k]) out[k] = f[k];
  return out;
}

/** ขั้นปัจจุบัน of a list row ({ status, progress }). */
export function currentStepText(it) {
  if (it.status === "cancelled") return "—";
  if (it.status === "approved") return "อนุมัติแล้ว";
  return PROGRESS_STEPS[it.progress?.position ?? 0];
}

/** การเบิกเบี้ยเลี้ยง as text ("เบี้ยเลี้ยง 500 บาท/ท่าน", "ไม่เบิกเบี้ยเลี้ยง"), "-" before HR chose. */
export function allowanceText(hr) {
  const label = ALLOWANCE_OPTION_LABELS[hr?.allowanceOption];
  if (!label) return "-";
  return label.replace("…", hr.amountPerPerson != null ? String(hr.amountPerPerson) : "-");
}
