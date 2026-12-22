/**
 * The period filter of the HR lists (round 55): การลาทั้งหมด and
 * คำขอทำงานนอกสถานที่ทั้งหมด. Pure and browser-safe.
 *
 * URL params hold the choice — never component state:
 *   ?period=all                       ทั้งหมด (no date limit)
 *   ?period=day&date=YYYY-MM-DD       วัน
 *   ?period=month&month=YYYY-MM       เดือน
 *   ?period=year&year=YYYY            ปี
 *   ?period=range&from=…&to=…         กำหนดช่วง (a reversed range is swapped)
 * A missing `period` means the page's default type; a missing or invalid
 * value means that type's default (today, this month, this year, this
 * month's first–last day). readPeriod turns them into { from, to } date keys,
 * or null for ทั้งหมด.
 */
import { parseDateKey, todayKey } from "./leave/countLeave.js";

export const PERIOD_TYPES = ["all", "day", "month", "year", "range"];
export const PERIOD_LABELS = { all: "ทั้งหมด", day: "วัน", month: "เดือน", year: "ปี", range: "กำหนดช่วง" };
/** Every URL param the filter owns (a page clears these when the type changes). */
export const PERIOD_PARAMS = ["period", "date", "month", "year", "from", "to"];

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const YEAR_RE = /^(\d{4})$/;
const pad = (n) => String(n).padStart(2, "0");
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** { from, to } of a "YYYY-MM" month. */
export function monthBounds(month) {
  const [y, m] = month.split("-").map(Number);
  return { from: `${month}-01`, to: `${month}-${pad(lastDay(y, m))}` };
}

const validYear = (s) => YEAR_RE.test(s) && Number(s) >= 1900 && Number(s) <= 2999;

/**
 * Params (URLSearchParams or a plain object) → { type, date, month, year,
 * from, to, range } where `range` is { from, to } date keys, or null (ทั้งหมด).
 * Every value field is filled (with its default) whatever the type, so the
 * control beside the segments always has something to show.
 */
export function readPeriod(params, { defaultType = "month", today = todayKey() } = {}) {
  const get = (k) => String((typeof params?.get === "function" ? params.get(k) : params?.[k]) ?? "").trim();
  const raw = get("period");
  const type = PERIOD_TYPES.includes(raw) ? raw : PERIOD_TYPES.includes(defaultType) ? defaultType : "month";
  const thisMonth = today.slice(0, 7);
  const date = parseDateKey(get("date")) || today;
  const month = MONTH_RE.test(get("month")) && validYear(get("month").slice(0, 4)) ? get("month") : thisMonth;
  const year = validYear(get("year")) ? get("year") : today.slice(0, 4);
  const mb = monthBounds(thisMonth);
  let from = parseDateKey(get("from")) || mb.from;
  let to = parseDateKey(get("to")) || mb.to;
  if (from > to) [from, to] = [to, from];

  let range = null;
  if (type === "day") range = { from: date, to: date };
  else if (type === "month") range = monthBounds(month);
  else if (type === "year") range = { from: `${year}-01-01`, to: `${year}-12-31` };
  else if (type === "range") range = { from, to };
  return { type, date, month, year, from, to, range };
}

/**
 * The URL patch that selects `type` keeping the values of `p` (readPeriod's
 * result): its own params set, every other period param removed ("").
 */
export function periodPatch(p, type, values = {}) {
  const v = { ...p, ...values };
  const patch = Object.fromEntries(PERIOD_PARAMS.map((k) => [k, ""]));
  patch.period = type;
  if (type === "day") patch.date = v.date;
  if (type === "month") patch.month = v.month;
  if (type === "year") patch.year = v.year;
  if (type === "range") {
    const [a, b] = v.from <= v.to ? [v.from, v.to] : [v.to, v.from];
    patch.from = a;
    patch.to = b;
  }
  return patch;
}

/** The period's own params, for an export link (only the selected type's values). */
export function periodQuery(p) {
  const patch = periodPatch(p, p.type);
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v));
}

/** A short text for file names: "all", "2026-12-22", "2026-12", "2026", "2026-12-01_2026-12-31". */
export function periodSlug(p) {
  if (!p.range) return "all";
  if (p.type === "day") return p.date;
  if (p.type === "month") return p.month;
  if (p.type === "year") return p.year;
  return `${p.range.from}_${p.range.to}`;
}
