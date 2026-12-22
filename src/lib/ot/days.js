/**
 * Which days an OT request may be made for (round 53; round 54 reuses it).
 * Pure and browser-safe: the ขอทำ OT calendar shows it live, the server
 * re-checks it on every submit.
 *
 * A day is eligible when it is in the Holiday collection (reason = the
 * holiday's name, which wins over the weekday) or is a weekly day off from
 * LeaveSettings (default Sat / Sun; reason "วันเสาร์" / "วันอาทิตย์").
 * Dates are Bangkok date keys "YYYY-MM-DD" (lib/leave/countLeave.js).
 */
import { DEFAULT_WEEKLY_DAYS_OFF, dateKeyOf, parseDateKey, weekdayOf } from "../leave/countLeave.js";

export const WEEKDAY_NAMES_TH = ["วันอาทิตย์", "วันจันทร์", "วันอังคาร", "วันพุธ", "วันพฤหัสบดี", "วันศุกร์", "วันเสาร์"];

/** [{ date, name }] (date: key, Date or ISO) or a Map key → name → Map key → name. */
function holidayMapOf(holidays) {
  if (holidays instanceof Map) return holidays;
  const map = new Map();
  for (const h of holidays || []) {
    const k = dateKeyOf(h?.date);
    if (k) map.set(k, (h.name || "").trim() || "วันหยุด");
  }
  return map;
}

/**
 * otDayInfo(key, { weeklyDaysOff, holidays })
 *   → { isHoliday, reason, kind: "holiday" | "weekly" | null }
 * `reason` is the holiday's name, or the weekday ("วันเสาร์"), or "" for an
 * ordinary working day (isHoliday false).
 */
export function otDayInfo(key, { weeklyDaysOff = DEFAULT_WEEKLY_DAYS_OFF, holidays = [] } = {}) {
  const k = parseDateKey(key);
  if (!k) return { isHoliday: false, reason: "", kind: null };
  const map = holidayMapOf(holidays);
  if (map.has(k)) return { isHoliday: true, reason: map.get(k), kind: "holiday" };
  const wd = weekdayOf(k);
  const off = Array.isArray(weeklyDaysOff) ? weeklyDaysOff : DEFAULT_WEEKLY_DAYS_OFF;
  if (off.includes(wd)) return { isHoliday: true, reason: WEEKDAY_NAMES_TH[wd], kind: "weekly" };
  return { isHoliday: false, reason: "", kind: null };
}

/** The day reason as the pages show it: "วันหยุด: วันสิ้นปี" for a holiday, "วันเสาร์" for a weekly day off. */
export const dayReasonText = (reason, kind) => (kind === "holiday" ? `วันหยุด: ${reason}` : reason || "");

export const NOT_OT_DAY = "ขอทำ OT ได้เฉพาะวันเสาร์ วันอาทิตย์ และวันหยุดในปฏิทิน 9Expert";
