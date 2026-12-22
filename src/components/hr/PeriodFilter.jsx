"use client";

/**
 * The period filter of the HR lists (round 55, Figma "ตัวกรองช่วงเวลา"):
 * segments ทั้งหมด / วัน / เดือน / ปี / กำหนดช่วง and, beside them, one date;
 * month + year (พ.ศ.); year; or from–to. Controlled by the URL: `value` is
 * lib/period.js readPeriod(searchParams) and every change calls
 * `onChange(patch)` with the URL params to write (empty = remove). It holds
 * no copy of the filter.
 */
import { ChevronDown } from "lucide-react";
import ThaiDatePicker from "../ThaiDatePicker";
import { INPUT, NAVY, SLATE } from "./hrUi";
import { THAI_MONTHS } from "@/lib/leaveRules";
import { todayKey } from "@/lib/leave/countLeave";
import { PERIOD_LABELS, PERIOD_TYPES, periodPatch } from "@/lib/period";

function Select({ value, onChange, label, children, testid, className = "" }) {
  return (
    <div className={`relative ${className}`}>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={`${INPUT} appearance-none pr-9`} data-testid={testid}>
        {children}
      </select>
      <ChevronDown size={17} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" style={{ color: SLATE }} />
    </div>
  );
}

/** Years to offer: six back, one ahead, plus the selected one. */
function yearOptions(selected) {
  const now = Number(todayKey().slice(0, 4));
  const ys = new Set([selected]);
  for (let y = now - 6; y <= now + 1; y += 1) ys.add(y);
  return [...ys].sort((a, b) => b - a);
}

export default function PeriodFilter({ value: p, onChange, idPrefix = "period" }) {
  const set = (type, values) => onChange(periodPatch(p, type, values));
  const [my, mm] = p.month.split("-");
  return (
    <div className="flex w-full flex-wrap items-center gap-2 md:w-auto" data-testid="period-filter" data-type={p.type}>
      <div role="tablist" aria-label="ช่วงเวลา" className="grid w-full grid-cols-5 rounded-xl p-1 md:inline-flex md:w-auto" style={{ background: "#E9EEF6" }}>
        {PERIOD_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={p.type === t}
            onClick={() => p.type !== t && set(t)}
            className="min-h-[40px] whitespace-nowrap rounded-lg px-2 text-[13px] font-semibold md:px-3.5 md:text-[14px]"
            style={p.type === t ? { background: "#fff", color: NAVY, boxShadow: "0 1px 2px rgba(13,27,42,.08)" } : { color: SLATE }}
            data-testid={`period-${t}`}
          >
            {PERIOD_LABELS[t]}
          </button>
        ))}
      </div>

      {p.type === "day" && (
        <div className="w-full sm:w-[170px]">
          <ThaiDatePicker id={`${idPrefix}-date`} value={p.date} onChange={(date) => date && set("day", { date })} testid="period-date" />
        </div>
      )}
      {p.type === "month" && (
        <div className="flex w-full gap-2 sm:w-auto">
          <Select value={mm} onChange={(m) => set("month", { month: `${my}-${m}` })} label="เดือน" testid="period-month" className="flex-1 sm:w-[150px] sm:flex-none">
            {THAI_MONTHS.map((name, i) => (
              <option key={name} value={String(i + 1).padStart(2, "0")}>
                {name}
              </option>
            ))}
          </Select>
          <Select value={my} onChange={(y) => set("month", { month: `${y}-${mm}` })} label="ปี พ.ศ." testid="period-month-year" className="w-[110px]">
            {yearOptions(Number(my)).map((y) => (
              <option key={y} value={y}>
                {y + 543}
              </option>
            ))}
          </Select>
        </div>
      )}
      {p.type === "year" && (
        <Select value={p.year} onChange={(year) => set("year", { year })} label="ปี พ.ศ." testid="period-year" className="w-full sm:w-[120px]">
          {yearOptions(Number(p.year)).map((y) => (
            <option key={y} value={y}>
              {y + 543}
            </option>
          ))}
        </Select>
      )}
      {p.type === "range" && (
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="min-w-0 flex-1 sm:w-[160px] sm:flex-none">
            <ThaiDatePicker id={`${idPrefix}-from`} value={p.from} onChange={(from) => from && set("range", { from })} testid="period-from" />
          </div>
          <span className="text-[13px]" style={{ color: SLATE }}>
            ถึง
          </span>
          <div className="min-w-0 flex-1 sm:w-[160px] sm:flex-none">
            <ThaiDatePicker id={`${idPrefix}-to`} value={p.to} min={p.from} onChange={(to) => to && set("range", { to })} testid="period-to" />
          </div>
        </div>
      )}
    </div>
  );
}
