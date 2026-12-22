/**
 * Weekday vs holiday OT (round 54). Holiday OT is paid at a different rate,
 * so the two are never mixed in a list or a total (this system does not
 * calculate pay). Pure and browser-safe.
 *
 * The day type is COMPUTED when reading, never stored: otDayInfo (round 53,
 * weekly days off + the Holiday collection) decides it, so when HR adds or
 * fixes a holiday, old records move to the right group by themselves.
 */
import { dateKeyOf } from "../leave/countLeave.js";
import { otDayInfo } from "./days.js";

export const OT_DAY_TYPES = ["weekday", "holiday"];
export const OT_DAY_TYPE_LABELS = { weekday: "OT วันธรรมดา", holiday: "OT วันหยุด" };

const round2 = (n) => Math.round(n * 100) / 100;

/** { dayType: "weekday" | "holiday", dayReason } of one date key. `rules`: { weeklyDaysOff, holidays (array or Map) }. */
export function otDayTypeOf(date, rules) {
  const info = otDayInfo(dateKeyOf(date), rules);
  return info.isHoliday ? { dayType: "holiday", dayReason: info.reason } : { dayType: "weekday", dayReason: "" };
}

/** Records ({ date, hours, … }) with dayType / dayReason added. Build `rules.holidays` as a Map once for many records. */
export function classifyOt(records, rules) {
  const map = rules?.holidays instanceof Map ? rules : { ...rules, holidays: new Map((rules?.holidays || []).map((h) => [dateKeyOf(h.date), h.name])) };
  return (records || []).map((r) => ({ ...r, ...otDayTypeOf(r.date, map) }));
}

/** { weekday: { hours, count }, holiday: { hours, count }, total: { hours, count } } of classified records. */
export function splitTotals(records) {
  const out = { weekday: { hours: 0, count: 0 }, holiday: { hours: 0, count: 0 } };
  for (const r of records || []) {
    const t = out[r.dayType === "holiday" ? "holiday" : "weekday"];
    t.hours = round2(t.hours + (Number(r.hours) || 0));
    t.count += 1;
  }
  return { ...out, total: { hours: round2(out.weekday.hours + out.holiday.hours), count: out.weekday.count + out.holiday.count } };
}

/**
 * Per person from classified records: keyOf(record) → the person key,
 * personOf(record) → the person's fields. → [{ ...person, count,
 * weekdayHours, holidayHours, hours }] (insertion order; callers sort).
 */
export function splitByPerson(records, keyOf, personOf = () => ({})) {
  const map = new Map();
  for (const r of records || []) {
    const key = keyOf(r);
    if (!map.has(key)) map.set(key, { ...personOf(r), id: key, count: 0, weekdayHours: 0, holidayHours: 0, hours: 0 });
    const p = map.get(key);
    const h = Number(r.hours) || 0;
    p.count += 1;
    if (r.dayType === "holiday") p.holidayHours = round2(p.holidayHours + h);
    else p.weekdayHours = round2(p.weekdayHours + h);
    p.hours = round2(p.weekdayHours + p.holidayHours);
  }
  return [...map.values()];
}
