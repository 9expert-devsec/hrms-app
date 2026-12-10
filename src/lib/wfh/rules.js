/**
 * Work from home (WFH) — round 47. Pure rules shared by the pages and the
 * server. WFH is NOT leave: no quota, no QF-HRD-001. It follows the paper
 * form "แบบฟอร์มขออนุญาตปฏิบัติงานแบบ Work From Home (WFH)" and the leave
 * approval flow (lib/approvalFlow/engine.js): the same approvers (1)/(2),
 * the same HR signers, the same units and holiday / weekly-day-off count.
 */

/** เรื่อง on the form (fixed). */
export const WFH_SUBJECT = "ขออนุญาตปฏิบัติงานแบบ Work From Home (WFH)";
/** The "type" a WFH item shows on the approval page. */
export const WFH_TYPE_NAME = "Work from home";

/** "สาเหตุเนื่องจาก": the paper's three boxes, each with its own dotted line (reasonDetail). */
export const WFH_REASON_TYPES = ["sick", "still_ill", "other"];
export const WFH_REASON_LABELS = {
  sick: "ไม่สบาย เนื่องจากมีอาการไข้/ป่วยเป็น…",
  still_ill: "ยังมีอาการเจ็บป่วย ระบุอาการ…",
  other: "อื่นๆ (ระบุ)…",
};
/** Short form for lists ("ไม่สบาย" / "ยังมีอาการเจ็บป่วย" / "อื่นๆ"). */
export const WFH_REASON_SHORT = { sick: "ไม่สบาย", still_ill: "ยังมีอาการเจ็บป่วย", other: "อื่นๆ" };
/** The input placeholder of each box. */
export const WFH_REASON_PLACEHOLDERS = { sick: "เช่น ไข้หวัด มีไข้ต่ำ", still_ill: "ระบุอาการ", other: "ระบุ" };

/** The WFH unit labels (the leave units, "รายชั่วโมง" reads "ช่วงเวลา"). */
export const WFH_UNIT_LABELS = { full_day: "เต็มวัน", half_day: "ครึ่งวัน", hourly: "ช่วงเวลา" };

export const WFH_DETAIL_MAX = 300;
export const WFH_ADDRESS_MAX = 500;
export const WFH_CONTACT_MAX = 100;

/**
 * D1 — statuses that block an overlapping new WFH request (lib/wfh/requests.js
 * wfhOverlapError). WFH: everything still alive except `returned` (being
 * edited — resubmitting it is the way to change those dates) and
 * `cancelled`. Leave: pending or approved (incl. a pending cancel request).
 */
export const WFH_BLOCKING_STATUSES = ["pending_approval", "pending_hr", "approved", "cancel_requested"];
export const LEAVE_BLOCKING_STATUSES = ["pending_approval", "pending_hr", "approved", "cancel_requested"];

/* ── Work from home ทั้งหมด (HR, round 48) ─────────────────────── */

/** The status filter: its label and the statuses it covers (a pending cancel is still in effect → อนุมัติแล้ว). */
export const WFH_STATUS_FILTERS = {
  all: { label: "ทั้งหมด", statuses: null },
  pending: { label: "รออนุมัติ", statuses: ["pending_approval", "pending_hr"] },
  approved: { label: "อนุมัติแล้ว", statuses: ["approved", "cancel_requested"] },
  returned: { label: "ส่งกลับแก้ไข", statuses: ["returned"] },
  cancelled: { label: "ยกเลิก", statuses: ["cancelled"] },
};
/** Approved WFH that is in effect (counts for "WFH วันนี้"). */
export const WFH_IN_EFFECT = ["approved", "cancel_requested"];

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const bangkokToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });

/** The current Bangkok month as { from, to } date keys. */
export function currentMonthRange(today = bangkokToday()) {
  const [y, m] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
}

/**
 * Filters of Work from home ทั้งหมด from URL params (or an object):
 * { q, dept, from, to, status, page }. from / to default to the current
 * month and are swapped when reversed.
 */
export function readWfhFilters(params) {
  const get = (k) => String((typeof params?.get === "function" ? params.get(k) : params?.[k]) ?? "");
  const month = currentMonthRange();
  let from = DATE_KEY.test(get("from")) ? get("from") : month.from;
  let to = DATE_KEY.test(get("to")) ? get("to") : month.to;
  if (from > to) [from, to] = [to, from];
  return {
    q: get("q").trim(),
    dept: get("dept").trim(),
    from,
    to,
    status: WFH_STATUS_FILTERS[get("status")] ? get("status") : "all",
    page: Math.max(1, Number.parseInt(get("page"), 10) || 1),
  };
}

/** "เต็มวัน" / "ครึ่งวันเช้า" / "ครึ่งวันบ่าย" / "ช่วงเวลา 13:00–16:00" (the export's รูปแบบ). */
export function wfhUnitText(r) {
  if (r?.unit === "half_day") return r.halfDayPeriod === "afternoon" ? "ครึ่งวันบ่าย" : "ครึ่งวันเช้า";
  if (r?.unit === "hourly") return `ช่วงเวลา ${r.startTime || ""}–${r.endTime || ""}`;
  return "เต็มวัน";
}

/** "ไม่สบาย: ไข้หวัด มีไข้ต่ำ" */
export const wfhReasonText = (r) => `${WFH_REASON_SHORT[r?.reasonType] || "-"}${r?.reasonDetail ? `: ${r.reasonDetail}` : ""}`;

/** The filled contact channels as [label, value] pairs. */
export function wfhContacts(r) {
  return [
    ["โทรศัพท์", r?.contactPhone],
    ["Line", r?.contactLine],
    ["อื่นๆ", r?.contactOther],
  ].filter(([, v]) => typeof v === "string" && v.trim());
}
