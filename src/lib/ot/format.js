/** OT display helpers. Pure — browser-safe. */
import { dateKeyOf } from "../leave/countLeave.js";

export const MONTHS_TH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** 2 → "2.0", 1.5 → "1.5", 86.25 → "86.3" */
export const hoursNumber = (h) => (Math.round((Number(h) || 0) * 10) / 10).toFixed(1);

/** "2.0 ชม." */
export const formatOtHours = (h) => `${hoursNumber(h)} ชม.`;

/** "9 ธ.ค. · 19:42" (Bangkok) — บันทึกเมื่อ. */
export function recordedAtText(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  const [, m, day] = dateKeyOf(d).split("-").map(Number);
  const time = d.toLocaleTimeString("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" });
  return `${day} ${MONTHS_SHORT[m - 1]} · ${time}`;
}

/** "ม.ค.–ธ.ค. 2569" for a Gregorian year. */
export const yearRangeText = (year) => `ม.ค.–ธ.ค. ${Number(year) + 543}`;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Plain tasks (records before round 49, or an old client) as the rich-text
 * editor's bullet list — so editing an old entry starts from its items.
 */
export function htmlFromTasks(tasks) {
  const items = (tasks || []).filter(Boolean);
  return items.length ? `<ul>${items.map((t) => `<li><p>${esc(t)}</p></li>`).join("")}</ul>` : "";
}

/** "09/12/2569" — the export's วันที่ทำ. */
export function slashDateTh(value) {
  const k = dateKeyOf(value);
  if (!k) return "";
  const [y, m, d] = k.split("-");
  return `${d}/${m}/${Number(y) + 543}`;
}

/** "09/12/2569 19:42" (Bangkok) — the export's บันทึกเมื่อ. */
export function slashDateTimeTh(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" });
  return `${slashDateTh(d)} ${time}`;
}
