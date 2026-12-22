/**
 * ปฏิทินการลา (round 56) — pure rules shared by the page and the tests:
 * the URL params, the month grid (weeks start on Sunday), the chips of each
 * day and the colours. Browser-safe; every date is a Bangkok date key.
 */
import { addDays, todayKey, weekdayOf } from "./countLeave.js";
import { usageText } from "./usage.js";

/** Chips shown in a grid cell before "+n อีก". */
export const MAX_CHIPS_PER_DAY = 4;

/**
 * Colours by form category (and holidays). Text on its background is AA
 * (≥ 4.5:1): blue-900 / red-800 / amber-800 / indigo-800 / green-800.
 */
export const CATEGORY_COLORS = {
  annual: { bg: "#DBEAFE", border: "#93C5FD", text: "#1E3A8A", bar: "#2563EB" },
  sick: { bg: "#FEE2E2", border: "#FCA5A5", text: "#991B1B", bar: "#DC2626" },
  personal: { bg: "#FEF3C7", border: "#FCD34D", text: "#92400E", bar: "#D97706" },
  other: { bg: "#E0E7FF", border: "#A5B4FC", text: "#3730A3", bar: "#4F46E5" },
};
export const HOLIDAY_COLORS = { cell: "#F0FDF4", bg: "#DCFCE7", border: "#86EFAC", text: "#166534" };
export const LEGEND = [
  ["annual", "ลาพักร้อน"],
  ["sick", "ลาป่วย"],
  ["personal", "ลากิจ"],
  ["other", "ประเภทอื่น"],
];
export const categoryOf = (c) => (CATEGORY_COLORS[c] ? c : "other");

/** Chip of a LIMITED leave (round 57): slate-700 on slate-100, ≈ 9.6:1. */
export const LIMITED_COLORS = { bg: "#F1F5F9", border: "#CBD5E1", text: "#334155", bar: "#64748B" };

/**
 * The ONLY fields a viewer who may not open a leave's document gets
 * (round 57): who, which department, the days covered and the part of the
 * day. Never the type, category, status, used / quota figures, total amount
 * or the leave id. `key` is a render key that is not the leave id.
 */
export const LIMITED_FIELDS = ["key", "limited", "nickName", "name", "deptKey", "deptName", "unit", "halfDayPeriod", "startTime", "endTime", "startDate", "endDate", "dates"];

/**
 * A full calendar leave → its LIMITED form, built from the allow-list (the
 * full object is not touched). `dates` are the counted days, so excluded days
 * (weekly days off, holidays) stay skipped.
 */
export function limitedLeave(full, key) {
  const src = {
    key: String(key),
    limited: true,
    nickName: full.nickName,
    name: full.name,
    deptKey: full.deptKey,
    deptName: full.deptName,
    unit: full.unit,
    halfDayPeriod: full.halfDayPeriod,
    startTime: full.startTime,
    endTime: full.endTime,
    startDate: full.startDate,
    endDate: full.endDate,
    dates: (full.perDay || []).map((d) => d.date),
  };
  return Object.fromEntries(LIMITED_FIELDS.map((k) => [k, src[k] ?? null]));
}

/** Days of a calendar leave as { date, used } — LIMITED ones have no figure. */
const daysOf = (l) => (l.limited ? (l.dates || []).map((date) => ({ date, used: null })) : l.perDay || []);

const pad = (n) => String(n).padStart(2, "0");
const ID_RE = /^[0-9a-f]{24}$/i;

/**
 * URL params → { year, month (1–12), key "YYYY-MM", q, dept, type }.
 * A missing or invalid month / year means this month.
 */
export function readCalendarParams(params, today = todayKey()) {
  const get = (k) => String((typeof params?.get === "function" ? params.get(k) : params?.[k]) ?? "").trim();
  let year = Number(get("year"));
  let month = Number(get("month"));
  if (!Number.isInteger(year) || year < 1900 || year > 2999) year = Number(today.slice(0, 4));
  if (!Number.isInteger(month) || month < 1 || month > 12) month = Number(today.slice(5, 7));
  const dept = get("dept");
  return {
    year,
    month,
    key: `${year}-${pad(month)}`,
    q: get("q").slice(0, 100),
    dept: dept === "none" || ID_RE.test(dept) ? dept : "",
    type: ID_RE.test(get("type")) ? get("type") : "",
  };
}

/** { year, month } moved by `delta` months. */
export function shiftMonth(year, month, delta) {
  const i = year * 12 + (month - 1) + delta;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

/** First and last date key of a month. */
export function monthRange(year, month) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(last)}` };
}

/** The grid: weeks (Sunday first) of { date, inMonth, weekday }. 4–6 weeks. */
export function monthGrid(year, month) {
  const { from, to } = monthRange(year, month);
  const start = addDays(from, -weekdayOf(from));
  const weeks = [];
  for (let k = start; k <= to; ) {
    const week = [];
    for (let i = 0; i < 7; i += 1, k = addDays(k, 1)) week.push({ date: k, inMonth: k >= from && k <= to, weekday: i });
    weeks.push(week);
  }
  return weeks;
}

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");

/**
 * Does a leave pass the page filters (q on name / nickname, department, leave
 * type)? A LIMITED leave has no type, so a type filter never matches it.
 */
export function leaveMatches(l, { q = "", dept = "", type = "" } = {}) {
  if (dept && l.deptKey !== dept) return false;
  if (type && l.typeId !== type) return false;
  const needle = norm(q);
  return !needle || norm(`${l.name} ${l.nickName}`).includes(needle);
}

/**
 * date key → chips of that day: one per leave counted on it, with the day's
 * own figure ("5/6"). Sorted by nickname, then start date. Excluded days of a
 * leave (weekly days off, holidays) have no chip.
 */
export function chipsByDay(leaves, filters = {}) {
  const out = new Map();
  for (const l of leaves) {
    if (!leaveMatches(l, filters)) continue;
    for (const d of daysOf(l)) {
      if (!out.has(d.date)) out.set(d.date, []);
      out.get(d.date).push({ leave: l, date: d.date, figure: d.used == null ? "" : usageText({ usedDays: d.used, quotaDays: l.quotaDays }) });
    }
  }
  for (const list of out.values()) list.sort((a, b) => a.leave.nickName.localeCompare(b.leave.nickName, "th") || a.leave.startDate.localeCompare(b.leave.startDate));
  return out;
}

/** The small mark before the figure: "½" for a half day, the start time for an hourly leave. */
export function partialMark(l) {
  if (l.unit === "half_day") return "½";
  if (l.unit === "hourly" && l.startTime) return l.startTime;
  return "";
}
