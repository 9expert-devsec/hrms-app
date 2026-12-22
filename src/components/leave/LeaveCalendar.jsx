"use client";

/**
 * ปฏิทินการลา (round 56; Figma "ปฏิทินการลา" and "Popover · รายละเอียด
 * การลา"). Month, year, name search, แผนก and ประเภท live in the URL ONLY:
 * read from useSearchParams on every render and written with router.replace,
 * never copied into state (reload and Back keep them).
 *
 * Desktop (lg+): a Sunday-first month grid; holidays as a green cell with
 * their name; one chip per person and counted day — nickname, type name
 * (truncated with "…" when short of room) and the day's used / quota figure
 * ("5/6"). Up to 4 chips, then "+n อีก". A chip opens a popover with the
 * details; Esc or a click outside closes it, it stays inside the viewport
 * and focus moves into it. Phones / tablets: a list of the days that have a
 * holiday or a leave, with the same chips.
 *
 * Round 57: leaves whose document the viewer may not open arrive LIMITED from
 * the server (no type, status or figures): a grey "<ชื่อเล่น> ลา" chip and a
 * popover with only the name, department, dates and part of the day.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight, Loader2, Search, X } from "lucide-react";
import { BLUE, INPUT, LINE, MUTED, NAVY, PAGE, PAGE_BG, SLATE } from "../hr/hrUi";
import { THAI_MONTHS } from "@/lib/leaveRules";
import { STATUS_CHIPS } from "@/lib/leave/flow";
import { thaiDateRange, thaiDateShort } from "@/lib/leave/format";
import { formatUsageDays } from "@/lib/leave/usage";
import { todayKey } from "@/lib/leave/countLeave";
import {
  CATEGORY_COLORS,
  HOLIDAY_COLORS,
  LEGEND,
  LIMITED_COLORS,
  MAX_CHIPS_PER_DAY,
  chipsByDay,
  monthGrid,
  partialMark,
  readCalendarParams,
  shiftMonth,
} from "@/lib/leave/calendarRules";

const CARD = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 16 };
const DAY_NAMES = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const WEEKEND_RED = "#C81E1E"; // AA on white and on the grey outside-month cells
const SEARCH_DELAY_MS = 350;
const BTN = "inline-flex h-11 min-w-[44px] items-center justify-center rounded-xl border bg-white px-3 text-[14px] font-semibold transition-colors hover:bg-[#F5F8FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#005CFF]";

function Select({ value, onChange, label, testid, className = "", children }) {
  return (
    <div className={`relative ${className}`}>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={`${INPUT} appearance-none pr-9 font-semibold`} data-testid={testid}>
        {children}
      </select>
      <ChevronDown size={17} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" style={{ color: SLATE }} />
    </div>
  );
}

/** "21–22 ธ.ค. 2569", "8 ธ.ค. 2569 · ครึ่งวันเช้า", "3 ธ.ค. 2569 · 09:00–12:00". */
function datesText(l) {
  const range = thaiDateRange(l.startDate, l.endDate);
  if (l.unit === "half_day") return `${range} · ครึ่งวัน${l.halfDayPeriod === "afternoon" ? "บ่าย" : "เช้า"}`;
  if (l.unit === "hourly" && l.startTime) return `${range} · ${l.startTime}–${l.endTime}`;
  return range;
}

/** One leave chip: nickname + type on the left (the type truncates first), the mark and figure on the right. */
function Chip({ chip, onOpen, wide = false }) {
  const l = chip.leave;
  const c = l.limited ? LIMITED_COLORS : CATEGORY_COLORS[l.formCategory] || CATEGORY_COLORS.other;
  const mark = partialMark(l);
  const typeText = l.limited ? "ลา" : l.typeName;
  const label = l.limited ? `${l.nickName} ลา` : `${l.nickName} ${l.typeName}${chip.figure ? ` ใช้สิทธิ์ ${chip.figure}` : ""} — ${l.name}`;
  return (
    <button
      type="button"
      onClick={(e) => onOpen(chip, e.currentTarget)}
      title={label}
      aria-label={label}
      aria-haspopup="dialog"
      className={`flex w-full min-w-0 items-center gap-1 rounded-md border px-1.5 text-left leading-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#005CFF] ${wide ? "min-h-[36px] text-[13px]" : "h-[22px] text-[12px]"}`}
      style={{ background: c.bg, borderColor: c.border, color: c.text }}
      data-testid="cal-chip"
      data-date={chip.date}
      data-leave={l.key}
      data-limited={l.limited ? "1" : "0"}
    >
      <span className="flex min-w-0 flex-1 items-baseline gap-1 overflow-hidden whitespace-nowrap">
        <span className="shrink-0 font-semibold" data-testid="cal-chip-nick">
          {l.nickName}
        </span>
        <span className="min-w-0 truncate" data-testid="cal-chip-type">
          {typeText}
        </span>
      </span>
      {mark && <span className="hidden shrink-0 text-[10px] font-semibold opacity-90 xl:inline" data-testid="cal-chip-mark">{mark}</span>}
      {chip.figure && (
        <span className="shrink-0 font-bold" data-testid="cal-chip-figure">
          {chip.figure}
        </span>
      )}
    </button>
  );
}

function HolidayChip({ name }) {
  return (
    <p className="truncate rounded-md border px-1.5 py-1 text-[12px] font-semibold" title={name} style={{ background: HOLIDAY_COLORS.bg, borderColor: HOLIDAY_COLORS.border, color: HOLIDAY_COLORS.text }} data-testid="cal-holiday">
      {name}
    </p>
  );
}

/**
 * A popover anchored to `anchor` (a DOMRect), kept inside the viewport:
 * below the anchor, or above it when there is no room; Esc and a click
 * outside close it; focus moves into it and back to the opener on close.
 */
function Popover({ anchor, opener, onClose, title, children, testid }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !anchor) return;
    const m = 8;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = Math.min(Math.max(m, anchor.left), vw - w - m);
    let top = anchor.bottom + 6;
    if (top + h > vh - m) top = anchor.top - h - 6;
    top = Math.min(Math.max(m, top), Math.max(m, vh - h - m));
    left = Math.max(m, left);
    setPos({ left, top });
    el.focus();
  }, [anchor]);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && onClose();
    const onScroll = () => onClose();
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onScroll);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [onClose, opener]);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      className="fixed z-50 w-[320px] max-w-[calc(100vw-16px)] p-5 outline-none"
      style={{ ...CARD, left: pos.left, top: pos.top, boxShadow: "0 12px 32px rgba(13,27,42,.18)", maxHeight: "calc(100vh - 16px)", overflowY: "auto" }}
      data-testid={testid}
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <h2 className="min-w-0 text-[18px] font-bold" style={{ color: NAVY }}>
          {title}
        </h2>
        <button type="button" onClick={onClose} aria-label="ปิด" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg hover:bg-[#F5F8FF]" style={{ color: SLATE }} data-testid="cal-popover-close">
          <X size={18} />
        </button>
      </div>
      {children}
    </div>
  );
}

function DetailRow({ k, v }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2.5 text-[14px]" style={{ borderColor: LINE }}>
      <span style={{ color: SLATE }}>{k}</span>
      <span className="text-right font-semibold" style={{ color: NAVY }}>
        {v}
      </span>
    </div>
  );
}

/** Popover body of a LIMITED leave: name, department, "ลา", dates and the part of the day — nothing more. */
function LimitedDetail({ l }) {
  const part = l.unit === "half_day" ? `ครึ่งวัน${l.halfDayPeriod === "afternoon" ? "บ่าย" : "เช้า"}` : l.unit === "hourly" && l.startTime ? `${l.startTime}–${l.endTime}` : "";
  return (
    <div data-testid="cal-detail" data-limited="1">
      <p className="-mt-2 mb-2 text-[13px]" style={{ color: SLATE }}>
        {l.name} · {l.deptName}
      </p>
      <span className="inline-flex rounded-full border px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: LIMITED_COLORS.bg, borderColor: LIMITED_COLORS.border, color: LIMITED_COLORS.text }}>
        ลา
      </span>
      <div className="mt-2">
        <DetailRow k="วันที่" v={thaiDateRange(l.startDate, l.endDate)} />
        {part && <DetailRow k={l.unit === "hourly" ? "เวลา" : "ช่วงเวลา"} v={part} />}
      </div>
    </div>
  );
}

function LeaveDetail({ l }) {
  if (l.limited) return <LimitedDetail l={l} />;
  const c = CATEGORY_COLORS[l.formCategory] || CATEGORY_COLORS.other;
  const st = STATUS_CHIPS[l.status] || { label: l.status };
  const amount = l.unit === "half_day" ? `${formatUsageDays(l.days)} วัน (ครึ่งวัน${l.halfDayPeriod === "afternoon" ? "บ่าย" : "เช้า"})` : l.unit === "hourly" ? `${formatUsageDays(l.days)} วัน (${l.startTime}–${l.endTime})` : `${formatUsageDays(l.days)} วัน`;
  const Row = DetailRow;
  const pct = l.quotaDays ? Math.min(100, Math.round((l.usedDays / l.quotaDays) * 100)) : 0;
  return (
    <div data-testid="cal-detail">
      <p className="-mt-2 mb-2 text-[13px]" style={{ color: SLATE }}>
        {l.name} · {l.deptName}
      </p>
      <span className="inline-flex rounded-full border px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: c.bg, borderColor: c.border, color: c.text }}>
        {l.typeName}
      </span>
      <div className="mt-2">
        <Row k="วันที่" v={thaiDateRange(l.startDate, l.endDate)} />
        <Row k="จำนวน" v={amount} />
        <Row k="สถานะ" v={st.label} />
      </div>
      {l.usedDays != null && (
        <div className="mt-3" data-testid="cal-detail-usage">
          <div className="flex justify-between text-[14px]">
            <span style={{ color: SLATE }}>ใช้สิทธิ์ปีนี้</span>
            <span className="font-bold" style={{ color: NAVY }}>
              {l.quotaDays == null ? `${formatUsageDays(l.usedDays)} วัน` : `${formatUsageDays(l.usedDays)} จาก ${formatUsageDays(l.quotaDays)} วัน`}
            </span>
          </div>
          {l.quotaDays != null && (
            <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: "#E9EEF6" }} role="progressbar" aria-valuemin={0} aria-valuemax={l.quotaDays} aria-valuenow={l.usedDays} aria-label="ใช้สิทธิ์ปีนี้">
              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: BLUE }} />
            </div>
          )}
        </div>
      )}
      {l.canOpen && (
        <Link href={`/dashboard/leave/document?id=${l._id}`} className="mt-3 inline-block text-[14px] font-semibold" style={{ color: BLUE }} data-testid="cal-open-doc">
          เปิดใบลา
        </Link>
      )}
    </div>
  );
}

export default function LeaveCalendar() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const today = todayKey();
  const f = useMemo(() => readCalendarParams(new URLSearchParams(qs), today), [qs, today]);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [pop, setPop] = useState(null); // { kind: "leave" | "day", chip?, date?, anchor, opener }
  const searchRef = useRef(null);
  const searchTimer = useRef(null);

  const setParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(qs);
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "") next.delete(k);
        else next.set(k, String(v));
      }
      const s = next.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [qs, pathname, router]
  );
  const goMonth = (year, month) => setParams({ year, month });

  useEffect(() => {
    let alive = true;
    setError("");
    setPop(null);
    fetch(`/api/leave/calendar?year=${f.year}&month=${f.month}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => alive && (j.ok ? setData(j) : setError(j.message || "โหลดไม่สำเร็จ")))
      .catch(() => alive && setError("โหลดไม่สำเร็จ"));
    return () => {
      alive = false;
    };
  }, [f.year, f.month]);

  useEffect(() => {
    const el = searchRef.current;
    if (el && document.activeElement !== el && el.value !== f.q) el.value = f.q;
  }, [f.q]);
  useEffect(() => () => clearTimeout(searchTimer.current), []);
  const onSearch = (e) => {
    const v = e.target.value;
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setParams({ q: v.trim() }), SEARCH_DELAY_MS);
  };

  const ready = data && data.month === f.key;
  const weeks = useMemo(() => monthGrid(f.year, f.month), [f.year, f.month]);
  const chips = useMemo(() => (ready ? chipsByDay(data.leaves, f) : new Map()), [ready, data, f]);
  const holidays = useMemo(() => new Map((ready ? data.holidays : []).map((h) => [h.date, h.name])), [ready, data]);
  const hasLimited = ready && data.leaves.some((l) => l.limited);
  const closePop = useCallback(() => setPop(null), []);
  const openChip = (chip, el) => setPop({ kind: "leave", chip, anchor: el.getBoundingClientRect(), opener: el });
  const openDay = (date, el) => setPop({ kind: "day", date, anchor: el.getBoundingClientRect(), opener: el });

  const nowYear = Number(today.slice(0, 4));
  const years = [...new Set([f.year, ...Array.from({ length: 8 }, (_, i) => nowYear - 5 + i)])].sort((a, b) => a - b);
  const prev = shiftMonth(f.year, f.month, -1);
  const next = shiftMonth(f.year, f.month, 1);
  const listDays = weeks.flat().filter((d) => d.inMonth && (holidays.has(d.date) || chips.has(d.date)));

  return (
    <div className={PAGE} style={PAGE_BG}>
      <h1 className="sr-only">ปฏิทินการลา</h1>
      <div className="mx-auto max-w-[1400px] space-y-4" data-testid="leave-calendar" data-month={f.key}>
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
            <button type="button" onClick={() => goMonth(prev.year, prev.month)} aria-label="เดือนก่อนหน้า" className={BTN} style={{ borderColor: LINE, color: NAVY }} data-testid="cal-prev">
              <ChevronLeft size={18} />
            </button>
            <Select value={String(f.month)} onChange={(m) => goMonth(f.year, m)} label="เดือน" testid="cal-month" className="min-w-0 flex-1 lg:w-[160px] lg:flex-none">
              {THAI_MONTHS.map((n, i) => (
                <option key={n} value={String(i + 1)}>
                  {n}
                </option>
              ))}
            </Select>
            <Select value={String(f.year)} onChange={(y) => goMonth(y, f.month)} label="ปี พ.ศ." testid="cal-year" className="w-[104px]">
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  {y + 543}
                </option>
              ))}
            </Select>
            <button type="button" onClick={() => goMonth(next.year, next.month)} aria-label="เดือนถัดไป" className={BTN} style={{ borderColor: LINE, color: NAVY }} data-testid="cal-next">
              <ChevronRight size={18} />
            </button>
            <button type="button" onClick={() => setParams({ year: "", month: "" })} className={BTN} style={{ borderColor: LINE, color: NAVY }} data-testid="cal-today">
              วันนี้
            </button>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 lg:ml-auto lg:w-auto">
            <div className="relative w-full sm:w-[220px]">
              <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: MUTED }} />
              <input ref={searchRef} type="search" defaultValue={f.q} onChange={onSearch} placeholder="ค้นหาชื่อพนักงาน" aria-label="ค้นหาชื่อพนักงาน" className={`${INPUT} pl-10`} data-testid="cal-search" />
            </div>
            <Select value={f.dept} onChange={(dept) => setParams({ dept })} label="แผนก" testid="cal-dept" className="min-w-0 flex-1 sm:w-[160px] sm:flex-none">
              <option value="">ทุกแผนก</option>
              {(data?.departments || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              <option value="none">ไม่ระบุแผนก</option>
            </Select>
            <Select value={f.type} onChange={(type) => setParams({ type })} label="ประเภทการลา" testid="cal-type" className="min-w-0 flex-1 sm:w-[160px] sm:flex-none">
              <option value="">ทุกประเภท</option>
              {(data?.types || []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]" style={{ color: SLATE }} data-testid="cal-legend">
          {LEGEND.map(([cat, label]) => (
            <span key={cat} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="inline-block h-3.5 w-3.5 rounded border-2" style={{ background: CATEGORY_COLORS[cat].bg, borderColor: CATEGORY_COLORS[cat].bar }} />
              {label}
            </span>
          ))}
          {hasLimited && (
            <span className="inline-flex items-center gap-1.5" data-testid="cal-legend-limited">
              <span aria-hidden className="inline-block h-3.5 w-3.5 rounded border-2" style={{ background: LIMITED_COLORS.bg, borderColor: LIMITED_COLORS.bar }} />
              ลา (ไม่แสดงประเภท)
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-3.5 w-3.5 rounded border-2" style={{ background: HOLIDAY_COLORS.bg, borderColor: "#16A34A" }} />
            วันหยุด
          </span>
          <span className="font-semibold" style={{ color: NAVY }}>
            ตัวเลข = ใช้สิทธิ์ถึงวันที่เท่าไร / สิทธิ์ทั้งปี
          </span>
        </div>

        {hasLimited && f.type && (
          <p className="text-[13px]" style={{ color: SLATE }} data-testid="cal-type-note">
            การลาที่ไม่แสดงประเภทจะไม่อยู่ในผลกรองนี้
          </p>
        )}

        {error && (
          <p role="alert" className="rounded-xl px-3 py-2 text-[13px]" style={{ background: "#FEF2F2", color: "#B91C1C" }}>
            {error}
          </p>
        )}

        {!ready && !error ? (
          <div className="flex justify-center py-16" style={CARD}>
            <Loader2 size={22} className="animate-spin" style={{ color: BLUE }} />
          </div>
        ) : !ready ? null : (
          <>
            {/* Grid (lg+) */}
            <div className="hidden overflow-hidden lg:block" style={CARD} data-testid="cal-grid" data-weeks={weeks.length}>
              <div className="grid grid-cols-7" style={{ background: "#F8FAFD", borderBottom: `1px solid ${LINE}` }}>
                {DAY_NAMES.map((n, i) => (
                  <div key={n} className="py-2.5 text-center text-[13px] font-semibold" style={{ color: i === 0 || i === 6 ? WEEKEND_RED : SLATE }}>
                    {n}
                  </div>
                ))}
              </div>
              {weeks.map((week, wi) => (
                <div key={week[0].date} className="grid grid-cols-7" style={{ borderTop: wi ? `1px solid ${LINE}` : undefined }} data-testid="cal-week">
                  {week.map((d) => {
                    const hol = d.inMonth ? holidays.get(d.date) : null;
                    const list = d.inMonth ? chips.get(d.date) || [] : [];
                    const shown = list.length > MAX_CHIPS_PER_DAY ? list.slice(0, MAX_CHIPS_PER_DAY) : list;
                    const more = list.length - shown.length;
                    const isToday = d.date === data.today;
                    const numColor = !d.inMonth ? MUTED : hol ? HOLIDAY_COLORS.text : d.weekday === 0 || d.weekday === 6 ? WEEKEND_RED : NAVY;
                    return (
                      <div
                        key={d.date}
                        className="min-h-[112px] min-w-0 space-y-1 p-1.5"
                        style={{ borderLeft: d.weekday ? `1px solid ${LINE}` : undefined, background: !d.inMonth ? "#F3F5F9" : hol ? HOLIDAY_COLORS.cell : "#fff" }}
                        data-testid="cal-day"
                        data-date={d.date}
                        data-in-month={d.inMonth ? "1" : "0"}
                      >
                        <div className="flex justify-end">
                          <span
                            className="grid h-7 min-w-[28px] place-items-center rounded-full px-1 text-[13px] font-semibold"
                            style={isToday ? { background: BLUE, color: "#fff" } : { color: numColor }}
                            data-testid={isToday ? "cal-today-num" : undefined}
                          >
                            {Number(d.date.slice(8))}
                          </span>
                        </div>
                        {hol && <HolidayChip name={hol} />}
                        {shown.map((c) => (
                          <Chip key={`${c.leave.key}-${c.date}`} chip={c} onOpen={openChip} />
                        ))}
                        {more > 0 && (
                          <button type="button" onClick={(e) => openDay(d.date, e.currentTarget)} aria-haspopup="dialog" className="w-full rounded-md px-1.5 py-0.5 text-left text-[12px] font-semibold hover:bg-[#F5F8FF]" style={{ color: BLUE }} data-testid="cal-more">
                            +{more} อีก
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* List (phones / tablets) */}
            <div className="lg:hidden" data-testid="cal-list">
              {listDays.length === 0 ? (
                <p className="py-12 text-center text-[14px]" style={{ ...CARD, color: SLATE }}>
                  ไม่มีวันลาหรือวันหยุดในเดือนนี้
                </p>
              ) : (
                <ul className="space-y-3">
                  {listDays.map((d) => {
                    const hol = holidays.get(d.date);
                    return (
                      <li key={d.date} className="p-3" style={{ ...CARD, background: hol ? HOLIDAY_COLORS.cell : "#fff" }} data-testid="cal-list-day" data-date={d.date}>
                        <p className="mb-2 text-[14px] font-bold" style={{ color: d.date === data.today ? BLUE : NAVY }}>
                          {thaiDateShort(d.date)}
                          {d.date === data.today ? " · วันนี้" : ""}
                        </p>
                        <div className="space-y-1.5">
                          {hol && <HolidayChip name={hol} />}
                          {(chips.get(d.date) || []).map((c) => (
                            <Chip key={`${c.leave.key}-${c.date}`} chip={c} onOpen={openChip} wide />
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}

        <p className="text-[12px]" style={{ color: MUTED }}>
          คลิกชื่อเพื่อดูรายละเอียด · แสดงเฉพาะการลาที่อนุมัติแล้ว (รวมที่กำลังขอยกเลิก) · วันหยุดมาจาก ตั้งค่าการลา › วันหยุด
        </p>
      </div>

      {pop?.kind === "leave" && (
        <Popover anchor={pop.anchor} opener={pop.opener} onClose={closePop} title={pop.chip.leave.nickName} testid="cal-popover">
          <LeaveDetail l={pop.chip.leave} />
        </Popover>
      )}
      {pop?.kind === "day" && (
        <Popover anchor={pop.anchor} opener={pop.opener} onClose={closePop} title={`ลาวันที่ ${thaiDateShort(pop.date)}`} testid="cal-day-popover">
          <div className="space-y-1.5" data-testid="cal-day-list">
            {(chips.get(pop.date) || []).map((c) => (
              <Chip key={`${c.leave.key}-${c.date}`} chip={c} wide onOpen={(chip) => setPop({ ...pop, kind: "leave", chip })} />
            ))}
          </div>
        </Popover>
      )}
    </div>
  );
}
