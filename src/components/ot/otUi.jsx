"use client";

/**
 * Shared pieces of OT ของฉัน and OT ทั้งหมด (round 45): the entry fields
 * (the "บันทึก OT" card and HR's edit dialog use the same ones), the task
 * bullets, stat cards, the month picker and a small modal; round 54 adds the
 * weekday / holiday section heading and the คำขอ OT chip.
 */
import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import ThaiDatePicker from "../ThaiDatePicker";
import { BLUE, FIELD_LINE, INPUT, LINE, MUTED, NAVY, SLATE } from "../hr/hrUi";
import RichTextEditor from "../editor/RichTextEditor";
import RichTextView from "../editor/RichTextView";
import { OT_HOUR_OPTIONS, OT_MAX_HOURS, OT_STEP_HOURS, OT_TASKS_REQUIRED, OT_TEXT_MAX, currentMonth, monthLabel } from "@/lib/ot/rules";
import { MONTHS_TH, hoursNumber, htmlFromTasks } from "@/lib/ot/format";
import { todayKey } from "@/lib/leave/countLeave";

export const CARD = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 16 };

/** fetch JSON; throws Error(message) on a non-2xx / ok:false answer. */
export async function api(url, opts = {}) {
  const res = await fetch(url, { cache: "no-store", ...opts, headers: { "Content-Type": "application/json", ...(opts.headers || {}) } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.ok === false) throw new Error(j.message || j.error || "เกิดข้อผิดพลาด");
  return j;
}

/** An empty entry form: today, 1 hour, no tasks (the editor is one empty paragraph). */
export const emptyEntry = () => ({ date: todayKey(), hours: "1", tasksHtml: "" });
/** An entry → form values; a record before round 49 opens as its tasks in a bullet list. */
export const entryToForm = (e) => ({ date: e.date, hours: String(e.hours), tasksHtml: e.tasksHtml || htmlFromTasks(e.tasks) });
/** Form values → the API body (the server sanitises tasksHtml and derives tasks from it). */
export const formToBody = (f) => JSON.stringify({ date: f.date, hours: Number(f.hours), tasksHtml: f.tasksHtml || "" });
/** Checked before sending: an empty งานที่ทำ (the editor gives "" for blank text) → the server's own message, else "". */
export const formProblem = (f) => (f.tasksHtml ? "" : OT_TASKS_REQUIRED);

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
        <RichTextEditor
          id={`${idPrefix}-tasks`}
          testid={`${idPrefix}-tasks`}
          value={value.tasksHtml}
          onChange={(tasksHtml) => set({ tasksHtml })}
          minHeight={120}
          maxLength={OT_TEXT_MAX}
        />
        <Hint>ขึ้นบรรทัดใหม่ = 1 รายการ</Hint>
      </div>
    </div>
  );
}

/** งานที่ทำ in a table: the sanitised rich text, or (records before round 49) the plain bullets. */
export function TaskList({ entry, testid }) {
  return <RichTextView html={entry.tasksHtml} tasks={entry.tasks} testid={testid} />;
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

/** A centred dialog with a title and a close button. `wide`: 520 px instead of 440 (ขอทำ OT › เปลี่ยนวัน). */
export function Modal({ title, onClose, children, testid, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0D1B2A]/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} data-testid={testid} className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl ${wide ? "sm:max-w-[520px]" : "sm:max-w-[440px]"}`}>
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

/* ── Round 54: weekday / holiday sections ─────────────────────── */

/** Section colours: weekday blue, holiday green (Figma 24:67 / 24:555). */
export const DAY_TYPE_COLORS = { weekday: "#005CFF", holiday: "#16A34A" };

/** A section heading with its own total: "● OT วันธรรมดา   รวม 12.5 ชม. · 6 รายการ". */
export function SectionHead({ type, label, total, testid }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 md:px-5" style={{ borderBottom: `1px solid ${LINE}` }} data-testid={testid}>
      <h2 className="flex items-center gap-2 text-[16px] font-bold" style={{ color: NAVY }}>
        <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: DAY_TYPE_COLORS[type] }} />
        {label}
      </h2>
      <p className="text-[13px]" style={{ color: SLATE }} data-testid={testid ? `${testid}-total` : undefined}>
        รวม <b style={{ color: NAVY }}>{hoursNumber(total.hours)} ชม.</b> · {total.count} รายการ
      </p>
    </div>
  );
}

/** "คำขอ OT" of a holiday record: an approved OtWorkRequest exists that day, or not. */
export function RequestChip({ has }) {
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold"
      style={has ? { background: "#DCFCE7", color: "#15803D" } : { background: "#FEF3C7", color: "#B45309" }}
      data-testid="ot-request-chip"
    >
      {has ? "มีคำขอ" : "ไม่มีคำขอ"}
    </span>
  );
}

export function EmptySection() {
  return (
    <p className="py-8 text-center text-[14px]" style={{ color: SLATE }} data-testid="ot-section-empty">
      ไม่มีรายการ
    </p>
  );
}
