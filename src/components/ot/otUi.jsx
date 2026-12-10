"use client";

/**
 * Shared pieces of OT ของฉัน and OT ทั้งหมด (round 45): the entry fields
 * (the "บันทึก OT" card and HR's edit dialog use the same ones), the task
 * bullets, stat cards, the month picker and a small modal.
 */
import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import ThaiDatePicker from "../ThaiDatePicker";
import { BLUE, FIELD_LINE, INPUT, LINE, MUTED, NAVY, SLATE } from "../hr/hrUi";
import { OT_HOUR_OPTIONS, OT_MAX_HOURS, OT_STEP_HOURS, currentMonth, monthLabel } from "@/lib/ot/rules";
import { MONTHS_TH, hoursNumber } from "@/lib/ot/format";
import { todayKey } from "@/lib/leave/countLeave";

export const CARD = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 16 };

/** fetch JSON; throws Error(message) on a non-2xx / ok:false answer. */
export async function api(url, opts = {}) {
  const res = await fetch(url, { cache: "no-store", ...opts, headers: { "Content-Type": "application/json", ...(opts.headers || {}) } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.ok === false) throw new Error(j.message || j.error || "เกิดข้อผิดพลาด");
  return j;
}

/** An empty entry form: today, 1 hour, no tasks. */
export const emptyEntry = () => ({ date: todayKey(), hours: "1", tasks: "" });
/** An entry → form values. */
export const entryToForm = (e) => ({ date: e.date, hours: String(e.hours), tasks: (e.tasks || []).join("\n") });

function Label({ htmlFor, children }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[14px] font-semibold" style={{ color: NAVY }}>
      {children} <span style={{ color: "#DC2626" }}>*</span>
    </label>
  );
}
const Hint = ({ children }) => (
  <p className="mt-1 text-[12px]" style={{ color: MUTED }}>
    {children}
  </p>
);

/** วันที่ทำ · จำนวนชั่วโมง · งานที่ทำ. Future dates are disabled (B1). */
export function OtFields({ value, onChange, idPrefix = "ot" }) {
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor={`${idPrefix}-date`}>วันที่ทำ</Label>
        <ThaiDatePicker id={`${idPrefix}-date`} value={value.date} onChange={(date) => set({ date })} max={todayKey()} testid={`${idPrefix}-date`} />
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-hours`}>จำนวนชั่วโมง</Label>
        <div className="relative">
          <select id={`${idPrefix}-hours`} data-testid={`${idPrefix}-hours`} value={value.hours} onChange={(e) => set({ hours: e.target.value })} className={`${INPUT} appearance-none pr-10`}>
            {OT_HOUR_OPTIONS.map((h) => (
              <option key={h} value={String(h)}>
                {hoursNumber(h)} ชม.
              </option>
            ))}
          </select>
          <ChevronDown size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" style={{ color: SLATE }} />
        </div>
        <Hint>
          ทีละ {OT_STEP_HOURS} ชม. · สูงสุด {OT_MAX_HOURS} ชม.
        </Hint>
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-tasks`}>งานที่ทำ</Label>
        <textarea
          id={`${idPrefix}-tasks`}
          data-testid={`${idPrefix}-tasks`}
          value={value.tasks}
          onChange={(e) => set({ tasks: e.target.value })}
          rows={5}
          placeholder={"เช่น\nCoding Project 9exp-studio\nทดสอบ Flex Message แจ้งเตือนใน LINE"}
          className="w-full rounded-xl border bg-white px-3 py-2.5 text-[14px] leading-6 outline-none placeholder:text-[#8592A6] focus:ring-2 focus:ring-[#005CFF]/30"
          style={{ borderColor: FIELD_LINE, color: NAVY, resize: "vertical" }}
        />
        <Hint>ขึ้นบรรทัดใหม่ = 1 รายการ</Hint>
      </div>
    </div>
  );
}

/** งานที่ทำ as bullets, one line each. */
export function TaskList({ tasks }) {
  return (
    <ul className="space-y-1 text-[14px] leading-6" style={{ color: NAVY }}>
      {(tasks || []).map((t, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden="true">•</span>
          <span className="min-w-0 break-words">{t}</span>
        </li>
      ))}
    </ul>
  );
}

export function StatCard({ label, value, sub, testid }) {
  return (
    <div className="min-w-0 p-4 md:p-5" style={CARD} data-testid={testid}>
      <p className="text-[13px]" style={{ color: SLATE }}>
        {label}
      </p>
      <p className="mt-1 truncate text-[26px] font-bold leading-tight" style={{ color: NAVY }}>
        {value}
      </p>
      {sub ? (
        <p className="mt-1 text-[12px]" style={{ color: MUTED }}>
          {sub}
        </p>
      ) : null}
    </div>
  );
}

/** "ธันวาคม 2569" with a calendar icon; a popover of 12 months with year arrows. Future months are disabled. */
export function MonthPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(value.slice(0, 4)));
  const wrap = useRef(null);
  const now = currentMonth();
  useEffect(() => {
    if (!open) return;
    setYear(Number(value.slice(0, 4)));
    const onDown = (e) => wrap.current && !wrap.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative" ref={wrap}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="ot-month"
        className="inline-flex h-11 items-center gap-2 rounded-xl border bg-white px-3.5 text-[15px] font-medium"
        style={{ borderColor: FIELD_LINE, color: NAVY }}
      >
        <CalendarDays size={18} style={{ color: SLATE }} />
        {monthLabel(value)}
        <ChevronDown size={16} style={{ color: SLATE }} />
      </button>
      {open && (
        <div role="dialog" aria-label="เลือกเดือน" className="absolute left-0 z-30 mt-2 w-[280px] rounded-2xl border bg-white p-3 shadow-lg" style={{ borderColor: LINE }}>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => setYear((y) => y - 1)} aria-label="ปีก่อนหน้า" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-[#F5F8FF]">
              <ChevronLeft size={18} />
            </button>
            <span className="text-[15px] font-semibold" style={{ color: NAVY }}>
              {year + 543}
            </span>
            <button type="button" onClick={() => setYear((y) => y + 1)} disabled={`${year + 1}-01` > now} aria-label="ปีถัดไป" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-[#F5F8FF] disabled:opacity-30">
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {MONTHS_TH.map((name, i) => {
              const m = `${year}-${String(i + 1).padStart(2, "0")}`;
              const active = m === value;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={m > now}
                  onClick={() => {
                    onChange(m);
                    setOpen(false);
                  }}
                  className="h-10 rounded-lg text-[13px] disabled:cursor-not-allowed disabled:opacity-30"
                  style={active ? { background: BLUE, color: "#fff", fontWeight: 600 } : { color: NAVY }}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** A centred dialog with a title and a close button. */
export function Modal({ title, onClose, children, testid }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0D1B2A]/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} data-testid={testid} className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 sm:max-w-[440px] sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[18px] font-bold" style={{ color: NAVY }}>
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="ปิด" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-[#F5F8FF]" style={{ color: SLATE }}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ErrorNote({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl px-3 py-2 text-[13px]" style={{ background: "#FEF2F2", color: "#B91C1C" }}>
      {children}
    </p>
  );
}
