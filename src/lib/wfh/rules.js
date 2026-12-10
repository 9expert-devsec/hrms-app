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
