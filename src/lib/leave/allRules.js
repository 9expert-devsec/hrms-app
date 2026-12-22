/**
 * การลาทั้งหมด (round 55, `leave_all`) filters from the URL. Pure and
 * browser-safe: the page reads them from useSearchParams on every render and
 * the API / export read the same params with the same function.
 *   q, dept ("" | department id | "none"), type ("" | leave type id),
 *   status ("" = ทั้งหมด | a STATUS_CHIPS key), page, and the period
 *   (lib/period.js; default = this month).
 */
import { STATUS_CHIPS } from "./flow.js";
import { readPeriod } from "../period.js";

export const LEAVE_ALL_PAGE_SIZE = 50;
/** สถานะ options: every status, current flow first, then the legacy ones. */
export const LEAVE_ALL_STATUSES = Object.keys(STATUS_CHIPS);
const ID_RE = /^[0-9a-f]{24}$/i;

export function readLeaveAllFilters(params, { today } = {}) {
  const get = (k) => String((typeof params?.get === "function" ? params.get(k) : params?.[k]) ?? "").trim();
  const dept = get("dept");
  return {
    q: get("q"),
    dept: dept === "none" || ID_RE.test(dept) ? dept : "",
    type: ID_RE.test(get("type")) ? get("type") : "",
    status: LEAVE_ALL_STATUSES.includes(get("status")) ? get("status") : "",
    page: Math.max(1, Number.parseInt(get("page"), 10) || 1),
    period: readPeriod(params, { defaultType: "month", ...(today ? { today } : {}) }),
  };
}

/** The filters as URL params (export link, tests): only what is set. */
export function leaveAllParams(f) {
  const out = {};
  for (const k of ["q", "dept", "type", "status"]) if (f[k]) out[k] = f[k];
  return out;
}
