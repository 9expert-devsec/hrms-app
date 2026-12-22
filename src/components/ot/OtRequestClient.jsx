"use client";

/**
 * ขอทำ OT (round 53): ask permission to work OT on a Saturday, Sunday or a
 * holiday in the 9Expert calendar — back-dating allowed. Left: three stats
 * and the caller's own requests (newest date first). Right: a 352-px form
 * card with an inline month calendar where only eligible days can be picked.
 * ?date=YYYY-MM-DD pre-selects the day (round 54 links here).
 * Desktop: two columns; phones: form, stats, then stacked cards.
 * NOT the OT record: hours actually worked still go to "OT ของฉัน".
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CalendarRange, Check, ChevronDown, ChevronLeft, ChevronRight, Info, Loader2, Send, X } from "lucide-react";
import { OT_NO_APPROVER_MESSAGE } from "@/lib/ot/approvers";
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, BLUE, FOCUS, INPUT, LINE, MUTED, NAVY, PAGE, PAGE_BG, SLATE } from "../hr/hrUi";
import { thaiDateShort } from "@/lib/leave/format";
import { parseDateKey, todayKey } from "@/lib/leave/countLeave";
import { MONTHS_TH, formatOtHours, hoursNumber } from "@/lib/ot/format";
import { monthLabel } from "@/lib/ot/rules";
import { NOT_OT_DAY, dayReasonText, otDayInfo } from "@/lib/ot/days";
import {
  BACKDATED_CHIP,
  OT_STATUS_CHIPS,
  OT_TIME_OPTIONS,
  OT_WORK_MAX,
  OT_CHANGE_REASON_MAX,
  defaultHours,
  hourOptions,
  isBackdated,
  timeRangeText,
  validateOtRequestInput,
} from "@/lib/ot/requestRules";
import { CARD, ErrorNote, Modal, api } from "./otUi";

const WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const DEFAULT_START = "09:00";
const DEFAULT_END = "12:00";
const TEXTAREA = "w-full rounded-xl border border-[#D6E0F0] bg-white px-3 py-2.5 text-[14px] text-[#0D1B2A] outline-none placeholder:text-[#8592A6] focus:ring-2 focus:ring-[#005CFF]/30";
const LINK_BTN = `inline-flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-xl border bg-white px-3 text-[13px] font-semibold transition-colors md:min-h-[34px] ${FOCUS}`;

const emptyForm = (date = "") => ({ date, startTime: DEFAULT_START, endTime: DEFAULT_END, hours: String(defaultHours(DEFAULT_START, DEFAULT_END)), work: "" });

/* ── calendar ───────────────────────────────────────────────── */

/** "YYYY-MM" → the month keys shown (leading blanks as null). */
function monthCells(ym) {
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`)];
}
const shiftMonth = (ym, n) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** Inline month calendar: only eligible days (weekly days off blue, holidays green with their name) can be picked. */
function OtCalendar({ value, onChange, rules, minMonth, maxMonth, initialMonth = null, testid = "ot-calendar" }) {
  const [view, setView] = useState(() => (value || initialMonth || todayKey()).slice(0, 7));
  useEffect(() => {
    if (value) setView(value.slice(0, 7));
  }, [value]);
  const today = todayKey();
  const [y, m] = view.split("-").map(Number);
  return (
    <div className="rounded-2xl border p-3" style={{ borderColor: LINE }} data-testid={testid} data-month={view}>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => setView((v) => shiftMonth(v, -1))} disabled={view <= minMonth} aria-label="เดือนก่อนหน้า" className={`grid h-9 w-9 place-items-center rounded-lg hover:bg-[#F5F8FF] disabled:opacity-30 ${FOCUS}`} data-testid={`${testid}-prev`}>
          <ChevronLeft size={18} />
        </button>
        <span className="text-[15px] font-semibold" style={{ color: NAVY }} aria-live="polite">
          {MONTHS_TH[m - 1]} {y + 543}
        </span>
        <button type="button" onClick={() => setView((v) => shiftMonth(v, 1))} disabled={view >= maxMonth} aria-label="เดือนถัดไป" className={`grid h-9 w-9 place-items-center rounded-lg hover:bg-[#F5F8FF] disabled:opacity-30 ${FOCUS}`} data-testid={`${testid}-next`}>
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center" role="grid" aria-label={`${MONTHS_TH[m - 1]} ${y + 543}`}>
        {WEEKDAYS.map((w) => (
          <span key={w} className="py-1 text-[12px]" style={{ color: MUTED }} role="columnheader">
            {w}
          </span>
        ))}
        {monthCells(view).map((k, i) => {
          if (!k) return <span key={`b${i}`} />;
          const info = otDayInfo(k, rules);
          const selected = k === value;
          const tone = selected
            ? { background: BLUE, color: "#fff", fontWeight: 700 }
            : info.kind === "holiday"
              ? { background: "#DCFCE7", color: "#166534", fontWeight: 600 }
              : info.kind === "weekly"
                ? { background: "#EEF4FF", color: "#1D4ED8", fontWeight: 600 }
                : { color: "#A3AEC0" };
          const label = `${thaiDateShort(k)}${info.isHoliday ? ` · ${dayReasonText(info.reason, info.kind)}` : " · วันทำงานปกติ ขอไม่ได้"}`;
          return (
            <button
              key={k}
              type="button"
              disabled={!info.isHoliday}
              onClick={() => onChange(k)}
              title={info.kind === "holiday" ? info.reason : undefined}
              aria-label={label}
              aria-pressed={selected}
              className={`h-10 rounded-lg text-[14px] disabled:cursor-not-allowed ${FOCUS}`}
              style={{ ...tone, boxShadow: k === today && !selected ? `inset 0 0 0 1px ${SLATE}` : undefined }}
              data-testid="ot-cal-day"
              data-date={k}
              data-kind={info.kind || "work"}
            >
              {Number(k.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ── fields ─────────────────────────────────────────────────── */

function Label({ htmlFor, children, required = true }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[14px] font-semibold" style={{ color: NAVY }}>
      {children} {required && <span style={{ color: "#DC2626" }}>*</span>}
    </label>
  );
}

function Select({ id, value, onChange, options, testid, render = (x) => x }) {
  return (
    <div className="relative">
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} appearance-none pr-9`} data-testid={testid}>
        {options.map((o) => (
          <option key={o} value={String(o)}>
            {render(o)}
          </option>
        ))}
      </select>
      <ChevronDown size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" style={{ color: SLATE }} />
    </div>
  );
}

/** เริ่ม · สิ้นสุด · จำนวนชั่วโมง. Changing a time resets the hours to end − start. */
function TimeFields({ value, onChange, idPrefix }) {
  const setTime = (patch) => {
    const next = { ...value, ...patch };
    onChange({ ...next, hours: String(defaultHours(next.startTime, next.endTime) || "") });
  };
  const options = hourOptions(value.startTime, value.endTime);
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor={`${idPrefix}-start`}>เริ่ม</Label>
          <Select id={`${idPrefix}-start`} value={value.startTime} onChange={(startTime) => setTime({ startTime })} options={OT_TIME_OPTIONS} testid={`${idPrefix}-start`} />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-end`}>สิ้นสุด</Label>
          <Select id={`${idPrefix}-end`} value={value.endTime} onChange={(endTime) => setTime({ endTime })} options={OT_TIME_OPTIONS} testid={`${idPrefix}-end`} />
        </div>
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-hours`}>จำนวนชั่วโมง</Label>
        {options.length ? (
          <Select id={`${idPrefix}-hours`} value={value.hours} onChange={(hours) => onChange({ ...value, hours })} options={options} testid={`${idPrefix}-hours`} render={(h) => `${hoursNumber(h)} ชม.`} />
        ) : (
          <p className="rounded-xl px-3 py-2.5 text-[13px]" style={{ background: "#FEF2F2", color: "#B91C1C" }} data-testid={`${idPrefix}-hours-none`}>
            เวลาสิ้นสุดต้องหลังเวลาเริ่ม (ข้ามเที่ยงคืนไม่ได้)
          </p>
        )}
        <p className="mt-1 text-[12px]" style={{ color: MUTED }}>
          หักเวลาพักแล้ว · ทีละ 0.5 ชม. · ไม่เกินช่วงเวลาเริ่ม–สิ้นสุด
        </p>
      </div>
    </>
  );
}

/* ── list bits ──────────────────────────────────────────────── */

function StatusChip({ status }) {
  const c = OT_STATUS_CHIPS[status] || { label: status, bg: "#EEF2F7", color: "#475569" };
  return (
    <span className="inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: c.bg, color: c.color }} data-testid="ot-req-status" data-status={status}>
      {c.label}
    </span>
  );
}
const BackdatedChip = () => (
  <span className="inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: BACKDATED_CHIP.bg, color: BACKDATED_CHIP.color }} data-testid="ot-req-backdated">
    {BACKDATED_CHIP.label}
  </span>
);

/** The line under งานที่จะทำ: who approved, why not approved, or the day-change link. */
function SubLine({ r }) {
  const parts = [];
  if (r.replaces?.date) parts.push(<span key="r">ขอใหม่แทน {thaiDateShort(r.replaces.date, { weekday: true }).replace(/ \d{4}$/, "")}</span>);
  if (r.replacedBy?.date) parts.push(<span key="b">เปลี่ยนไป {thaiDateShort(r.replacedBy.date, { weekday: true }).replace(/ \d{4}$/, "")}</span>);
  if (r.status === "approved") parts.push(<span key="a">{r.autoApproved ? "อนุมัติอัตโนมัติ" : `ผู้อนุมัติ: ${r.approverName || "-"}`}</span>);
  if (r.status === "returned" && r.returnInfo)
    parts.push(
      <span key="n" style={{ color: "#B91C1C" }} data-testid="ot-req-return-reason">
        ไม่อนุมัติโดย {r.returnInfo.byName}: {r.returnInfo.reason}
      </span>
    );
  if (!parts.length) return null;
  return (
    <p className="mt-0.5 flex flex-wrap gap-x-2 break-words text-[12px]" style={{ color: SLATE }} data-testid="ot-req-sub">
      {parts.reduce((acc, p, i) => (i ? [...acc, <span key={`d${i}`}>·</span>, p] : [p]), [])}
    </p>
  );
}

function RowActions({ r, onEdit, onChange, onCancel }) {
  const editable = r.status === "pending_approval" || r.status === "returned";
  if (r.status === "cancelled") return null;
  // Round 54: approved and already in OT ของฉัน → a chip only (the server refuses cancel / change-day then too).
  if (r.logged) {
    return (
      <div className="flex justify-end">
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold" style={{ background: "#DCFCE7", color: "#15803D" }} data-testid="ot-req-logged">
          <Check size={13} />
          ลง OT แล้ว
        </span>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap justify-end gap-2 md:flex-nowrap">
      {r.canLog && (
        <Link href={`/dashboard/ot?fromRequest=${r._id}`} className={LINK_BTN} style={{ borderColor: "#BBD3FF", background: "#EFF5FF", color: "#0047C7" }} data-testid="ot-req-log">
          บันทึกลง OT
        </Link>
      )}
      {editable ? (
        <button type="button" onClick={() => onEdit(r)} className={LINK_BTN} style={{ borderColor: LINE, color: NAVY }} data-testid="ot-req-edit">
          แก้ไข
        </button>
      ) : (
        <button type="button" onClick={() => onChange(r)} className={LINK_BTN} style={{ borderColor: LINE, color: NAVY }} data-testid="ot-req-change">
          เปลี่ยนวัน
        </button>
      )}
      <button type="button" onClick={() => onCancel(r)} className={LINK_BTN} style={{ borderColor: "#FECACA", color: "#B91C1C" }} data-testid="ot-req-cancel">
        ยกเลิก
      </button>
    </div>
  );
}

function Stat({ label, value, sub, testid }) {
  return (
    <div className="min-w-0 p-3 md:p-5" style={CARD} data-testid={testid}>
      <p className="truncate text-[12px] md:text-[13px]" style={{ color: SLATE }}>
        {label}
      </p>
      <p className="mt-1 truncate text-[20px] font-bold leading-tight md:text-[26px]" style={{ color: NAVY }}>
        {value}
      </p>
      {sub ? (
        <p className="mt-1 truncate text-[11px] md:text-[12px]" style={{ color: MUTED }}>
          {sub}
        </p>
      ) : null}
    </div>
  );
}

/* ── the page ───────────────────────────────────────────────── */

export default function OtRequestClient() {
  const searchParams = useSearchParams();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  // ?date= only pre-selects the day once; the form owns its values from then on.
  const [form, setForm] = useState(() => emptyForm(parseDateKey(searchParams.get("date") || "") || ""));
  const [editing, setEditing] = useState(null); // the row being edited
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [changing, setChanging] = useState(null); // row for เปลี่ยนวัน
  const [cancelling, setCancelling] = useState(null); // row to cancel

  const load = useCallback(async () => {
    setLoadError("");
    try {
      setData(await api("/api/ot-requests"));
    } catch (e) {
      setLoadError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const rules = useMemo(() => ({ weeklyDaysOff: data?.weeklyDaysOff, holidays: new Map((data?.holidays || []).map((h) => [h.date, h.name])) }), [data]);
  const today = data?.today || todayKey();
  const range = { min: `${Number(today.slice(0, 4)) - 2}-01`, max: `${Number(today.slice(0, 4)) + 1}-12` };
  const dayInfo = form.date ? otDayInfo(form.date, rules) : null;

  const reset = () => {
    setForm(emptyForm());
    setEditing(null);
    setFormError("");
  };

  const submit = async (e) => {
    e.preventDefault();
    setNotice("");
    const checked = validateOtRequestInput(form);
    if (!checked.ok) return setFormError(checked.error);
    if (!dayInfo?.isHoliday) return setFormError(NOT_OT_DAY);
    if (data?.approval?.mode === "missing") return setFormError("ยังไม่ได้กำหนดผู้อนุมัติ — ติดต่อฝ่ายบุคคล");
    if (data?.approval?.mode === "unset") return setFormError(OT_NO_APPROVER_MESSAGE);
    setSaving(true);
    setFormError("");
    try {
      const body = JSON.stringify({ ...checked.value, ...(editing ? { revision: editing.revision } : {}) });
      if (editing) await api(`/api/ot-requests/${editing._id}`, { method: "PATCH", body });
      else await api("/api/ot-requests", { method: "POST", body });
      setNotice(editing ? "ส่งคำขอที่แก้ไขแล้ว" : data?.approval?.mode === "auto" ? "อนุมัติคำขอแล้ว (ไม่มีผู้อนุมัติ)" : "ส่งคำขอแล้ว — รอผู้อนุมัติ");
      reset();
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (r) => {
    setEditing(r);
    setForm({ date: r.date, startTime: r.startTime, endTime: r.endTime, hours: String(r.hours), work: r.work });
    setFormError("");
    setNotice("");
    if (typeof window !== "undefined" && window.innerWidth < 1024) document.getElementById("ot-req-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const items = data?.items || [];
  const s = data?.stats;
  const approval = data?.approval;
  // Round 58: no OT approver and not set to automatic by HR → no request can be sent.
  const unset = approval?.mode === "unset";

  if (data && data.linked === false)
    return (
      <div className={PAGE} style={PAGE_BG}>
        <p className="mx-auto max-w-[640px] p-8 text-center text-[14px]" style={{ ...CARD, color: SLATE }}>
          บัญชีนี้ยังไม่ได้ผูกกับข้อมูลพนักงาน — ติดต่อฝ่ายบุคคล
        </p>
      </div>
    );

  return (
    <div className={PAGE} style={PAGE_BG}>
      <div className="mx-auto max-w-[1360px]" data-testid="ot-request-page">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_352px] lg:items-start">
          {/* Form: first on phones, right column on desktop. */}
          <form id="ot-req-form" onSubmit={submit} noValidate className="order-1 min-w-0 p-5 lg:order-2 lg:sticky lg:top-4" style={CARD} data-testid="ot-req-form" data-editing={editing ? editing._id : ""}>
            <h2 className="mb-4 text-[18px] font-bold" style={{ color: NAVY }}>
              {editing ? "แก้ไขคำขอ OT" : "ขอทำ OT"}
            </h2>
            {unset && (
              <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl px-3 py-2.5 text-[14px] font-semibold" style={{ background: "#FEF2F2", color: "#B91C1C", border: "1px solid #FECACA" }} data-testid="ot-req-unset">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
                {OT_NO_APPROVER_MESSAGE}
              </p>
            )}
            <div className="space-y-4">
              <div>
                <p className="mb-1.5 text-[14px] font-semibold" style={{ color: NAVY }}>
                  วันที่จะทำ <span style={{ color: "#DC2626" }}>*</span>
                </p>
                <OtCalendar value={form.date} onChange={(date) => setForm((f) => ({ ...f, date }))} rules={rules} minMonth={range.min} maxMonth={range.max} />
                <p className="mt-1.5 text-[12px]" style={{ color: MUTED }}>
                  น้ำเงิน = เสาร์–อาทิตย์ · เขียว = วันหยุด · เลือกวันที่ผ่านมาแล้วได้ ระบบจะติดป้าย “ขอย้อนหลัง”
                </p>
                {form.date && (
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-[13px]" style={{ color: NAVY }} data-testid="ot-req-picked">
                    <span className="font-semibold">{thaiDateShort(form.date)}</span>
                    {dayInfo?.isHoliday ? <span style={{ color: SLATE }}>{dayReasonText(dayInfo.reason, dayInfo.kind)}</span> : <span style={{ color: "#B91C1C" }}>{NOT_OT_DAY}</span>}
                    {isBackdated(form.date, today) && <BackdatedChip />}
                  </p>
                )}
              </div>
              <TimeFields value={form} onChange={setForm} idPrefix="ot-req" />
              <div>
                <Label htmlFor="ot-req-work">งานที่จะทำ</Label>
                <textarea
                  id="ot-req-work"
                  value={form.work}
                  onChange={(e) => setForm((f) => ({ ...f, work: e.target.value }))}
                  rows={3}
                  maxLength={OT_WORK_MAX}
                  placeholder="เช่น ทดสอบระบบ Classroom"
                  className={TEXTAREA}
                  data-testid="ot-req-work"
                />
                <p className="mt-1 text-right text-[12px]" style={{ color: MUTED }}>
                  {form.work.length}/{OT_WORK_MAX}
                </p>
              </div>
              <div className="rounded-xl px-3 py-2.5 text-[13px]" style={{ background: "#F5F7FB" }} data-testid="ot-req-approvers">
                {!approval ? (
                  <span style={{ color: SLATE }}>กำลังโหลดผู้อนุมัติ…</span>
                ) : approval.mode === "auto" ? (
                  <>
                    <p className="font-semibold" style={{ color: NAVY }}>ไม่มีผู้อนุมัติ — อนุมัติอัตโนมัติ</p>
                    <p style={{ color: SLATE }}>คำขอจะได้รับอนุมัติทันทีที่ส่ง</p>
                  </>
                ) : approval.mode === "unset" ? (
                  <p className="font-semibold" style={{ color: "#B91C1C" }}>{OT_NO_APPROVER_MESSAGE}</p>
                ) : approval.mode === "missing" ? (
                  <p className="font-semibold" style={{ color: "#B91C1C" }}>ยังไม่ได้กำหนดผู้อนุมัติ — ติดต่อฝ่ายบุคคล</p>
                ) : (
                  <>
                    <p className="font-semibold" style={{ color: NAVY }}>ส่งถึง {approval.approvers.map((a) => a.name).join(" / ")}</p>
                    <p style={{ color: SLATE }}>{approval.approvers.length > 1 ? "คนใดคนหนึ่งอนุมัติได้ · " : ""}แจ้งเตือนทางอีเมลและในเมนู อนุมัติคำขอ</p>
                  </>
                )}
              </div>
              <ErrorNote>{formError}</ErrorNote>
              {notice && (
                <p role="status" className="rounded-xl px-3 py-2 text-[13px]" style={{ background: "#ECFDF5", color: "#047857" }} data-testid="ot-req-notice">
                  {notice}
                </p>
              )}
              <div className="flex items-center justify-end gap-3">
                <button type="button" onClick={reset} className={BTN_SECONDARY} data-testid="ot-req-clear">
                  {editing ? "ยกเลิกการแก้ไข" : "ล้าง"}
                </button>
                <button type="submit" disabled={saving || !data || unset} className={BTN_PRIMARY} data-testid="ot-req-submit">
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  {editing ? "ส่งคำขออีกครั้ง" : "ส่งคำขอ"}
                </button>
              </div>
            </div>
          </form>

          <div className="order-2 min-w-0 space-y-4 lg:order-1">
            <p className="flex items-start gap-2 rounded-xl px-4 py-3 text-[13px]" style={{ background: "#EEF4FF", color: "#1D4ED8", border: "1px solid #DCE7FF" }} data-testid="ot-req-info">
              <Info size={15} className="mt-0.5 shrink-0" aria-hidden />
              ขอได้เฉพาะวันเสาร์ วันอาทิตย์ และวันหยุดในปฏิทิน 9Expert · ลืมขอไว้ก่อนทำ ขอย้อนหลังได้
            </p>
            <div className="grid grid-cols-3 gap-2 md:gap-3" data-testid="ot-req-stats">
              <Stat label="รออนุมัติ" value={s ? s.pending : "–"} sub="คำขอ" testid="stat-pending" />
              <Stat label="อนุมัติแล้วเดือนนี้" value={s ? s.approvedCount : "–"} sub="คำขอ" testid="stat-approved" />
              <Stat label="ชั่วโมงที่อนุมัติเดือนนี้" value={s ? formatOtHours(s.approvedHours) : "–"} sub={s ? monthLabel(s.month) : ""} testid="stat-hours" />
            </div>

            <ErrorNote>{loadError}</ErrorNote>

            <div style={{ ...CARD, overflow: "hidden" }} data-testid="ot-req-table">
              {!data && !loadError ? (
                <div className="flex justify-center py-14">
                  <Loader2 size={22} className="animate-spin" style={{ color: BLUE }} />
                </div>
              ) : items.length === 0 ? (
                <p className="py-14 text-center text-[14px]" style={{ color: SLATE }} data-testid="ot-req-empty">
                  ยังไม่มีคำขอทำ OT
                </p>
              ) : (
                <>
                  <table className="hidden w-full table-fixed border-collapse md:table">
                    <colgroup>
                      <col style={{ width: 150 }} />
                      <col style={{ width: 110 }} />
                      <col />
                      <col style={{ width: 110 }} />
                      <col style={{ width: 290 }} />
                    </colgroup>
                    <thead>
                      <tr className="text-left text-[13px]" style={{ background: "#F8FAFD", color: SLATE }}>
                        <th className="px-4 py-3 font-semibold">วันที่ขอทำ</th>
                        <th className="px-3 py-3 font-semibold">เวลา</th>
                        <th className="px-3 py-3 font-semibold">งานที่จะทำ</th>
                        <th className="px-3 py-3 font-semibold">สถานะ</th>
                        <th className="px-4 py-3">
                          <span className="sr-only">จัดการ</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((r) => (
                        <tr key={r._id} style={{ borderTop: `1px solid ${LINE}`, background: editing?._id === r._id ? "#F5F8FF" : undefined }} data-testid="ot-req-row" data-id={r._id} data-status={r.status}>
                          <td className="px-4 py-3.5 align-top">
                            <p className="text-[14px] font-semibold" style={{ color: NAVY }}>{thaiDateShort(r.date)}</p>
                            <p className="text-[12px]" style={{ color: SLATE }}>{r.dayReason}</p>
                          </td>
                          <td className="px-3 py-3.5 align-top">
                            <p className="text-[14px]" style={{ color: NAVY }}>{timeRangeText(r)}</p>
                            <p className="text-[12px]" style={{ color: SLATE }}>{formatOtHours(r.hours)}</p>
                          </td>
                          <td className="px-3 py-3.5 align-top">
                            <p className="line-clamp-2 whitespace-pre-line break-words text-[14px]" style={{ color: NAVY }} title={r.work}>{r.work}</p>
                            <SubLine r={r} />
                          </td>
                          <td className="px-3 py-3.5 align-top">
                            <div className="flex flex-col items-start gap-1">
                              <StatusChip status={r.status} />
                              {r.backdated && <BackdatedChip />}
                            </div>
                          </td>
                          <td className="px-3 py-3 align-top">
                            <RowActions r={r} onEdit={startEdit} onChange={setChanging} onCancel={setCancelling} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <ul className="md:hidden">
                    {items.map((r, i) => (
                      <li key={r._id} className="space-y-2 p-4" style={{ borderTop: i ? `1px solid ${LINE}` : undefined, background: editing?._id === r._id ? "#F5F8FF" : undefined }} data-testid="ot-req-card" data-id={r._id} data-status={r.status}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[14px] font-semibold" style={{ color: NAVY }}>{thaiDateShort(r.date)}</p>
                            <p className="text-[12px]" style={{ color: SLATE }}>
                              {r.dayReason} · {timeRangeText(r)} · {formatOtHours(r.hours)}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <StatusChip status={r.status} />
                            {r.backdated && <BackdatedChip />}
                          </div>
                        </div>
                        <p className="whitespace-pre-line break-words text-[14px]" style={{ color: NAVY }}>{r.work}</p>
                        <SubLine r={r} />
                        <RowActions r={r} onEdit={startEdit} onChange={setChanging} onCancel={setCancelling} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <p className="text-[12px]" style={{ color: MUTED }}>
              คำขอ OT เป็นการขออนุญาต · ชั่วโมงที่ทำจริงยังบันทึกที่ “OT ของฉัน” เหมือนเดิม
            </p>
          </div>
        </div>
      </div>

      {changing && (
        <ChangeDayDialog
          row={changing}
          rules={rules}
          range={range}
          onClose={() => setChanging(null)}
          onDone={async () => {
            setChanging(null);
            setNotice("ยกเลิกคำขอเดิมและส่งคำขอใหม่แล้ว");
            await load();
          }}
        />
      )}
      {cancelling && (
        <CancelDialog
          row={cancelling}
          onClose={() => setCancelling(null)}
          onDone={async () => {
            if (editing?._id === cancelling._id) reset();
            setCancelling(null);
            setNotice("ยกเลิกคำขอแล้ว");
            await load();
          }}
        />
      )}
    </div>
  );
}

/* ── dialogs ────────────────────────────────────────────────── */

function DayBox({ tone, title, date, startTime, endTime, hours, testid }) {
  const red = tone === "old";
  return (
    <div className="min-w-0 rounded-xl px-3 py-2.5" style={{ background: red ? "#FEF2F2" : "#EEF4FF" }} data-testid={testid}>
      <p className="text-[12px] font-semibold" style={{ color: red ? "#B91C1C" : "#1D4ED8" }}>{title}</p>
      <p className="text-[15px] font-bold" style={{ color: NAVY }}>{date ? thaiDateShort(date) : "เลือกวัน"}</p>
      <p className="text-[12px]" style={{ color: SLATE }}>
        {startTime}–{endTime} · {formatOtHours(hours)}
      </p>
    </div>
  );
}

/** เปลี่ยนวันทำ OT: the old and the new request side by side; one transaction on the server. */
function ChangeDayDialog({ row, rules, range, onClose, onDone }) {
  const [form, setForm] = useState({ date: "", startTime: row.startTime, endTime: row.endTime, hours: String(row.hours), work: row.work });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    const checked = validateOtRequestInput(form);
    if (!checked.ok) return setError(checked.error);
    if (!otDayInfo(form.date, rules).isHoliday) return setError(NOT_OT_DAY);
    if (!reason.trim()) return setError("กรุณาระบุเหตุผลที่เปลี่ยน");
    setBusy(true);
    setError("");
    try {
      await api(`/api/ot-requests/${row._id}/change`, {
        method: "POST",
        body: JSON.stringify({ date: form.date, startTime: form.startTime, endTime: form.endTime, hours: Number(form.hours), reason, revision: row.revision }),
      });
      await onDone();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal title="เปลี่ยนวันทำ OT" onClose={() => !busy && onClose()} testid="ot-change-dialog" wide>
      <p className="mb-3 text-[13px]" style={{ color: SLATE }}>
        ระบบจะยกเลิกคำขอเดิม แล้วส่งคำขอใหม่ให้หัวหน้าอนุมัติอีกครั้ง
      </p>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <DayBox tone="old" title={`คำขอเดิม · จะถูกยกเลิก`} date={row.date} startTime={row.startTime} endTime={row.endTime} hours={row.hours} testid="ot-change-old" />
        <DayBox tone="new" title="คำขอใหม่ · รออนุมัติ" date={form.date} startTime={form.startTime} endTime={form.endTime} hours={Number(form.hours) || 0} testid="ot-change-new" />
      </div>
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-[14px] font-semibold" style={{ color: NAVY }}>
            วันที่ใหม่ <span style={{ color: "#DC2626" }}>*</span>
          </p>
          <OtCalendar value={form.date} onChange={(date) => setForm((f) => ({ ...f, date }))} rules={rules} minMonth={range.min} maxMonth={range.max} initialMonth={row.date} testid="ot-change-calendar" />
          <p className="mt-1 text-[12px]" style={{ color: MUTED }}>เลือกได้เฉพาะเสาร์–อาทิตย์และวันหยุด</p>
        </div>
        <TimeFields value={form} onChange={setForm} idPrefix="ot-change" />
        <div>
          <Label htmlFor="ot-change-reason">เหตุผลที่เปลี่ยน</Label>
          <input id="ot-change-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={OT_CHANGE_REASON_MAX} placeholder="เช่น ห้องอบรมไม่ว่างวันเสาร์" className={INPUT} data-testid="ot-change-reason" />
        </div>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className={BTN_SECONDARY}>
            ปิด
          </button>
          <button type="button" onClick={submit} disabled={busy} className={BTN_PRIMARY} data-testid="ot-change-submit">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <CalendarRange size={16} />} ยกเลิกของเดิมและส่งคำขอใหม่
          </button>
        </div>
      </div>
    </Modal>
  );
}

function CancelDialog({ row, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const approved = row.status === "approved";
  const run = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/api/ot-requests/${row._id}/cancel`, { method: "POST", body: "{}" });
      await onDone();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal title="ยกเลิกคำขอทำ OT" onClose={() => !busy && onClose()} testid="ot-cancel-dialog">
      <p className="text-[14px]" style={{ color: NAVY }}>
        ยกเลิกคำขอทำ OT วันที่ {thaiDateShort(row.date)} ({timeRangeText(row)}) ใช่หรือไม่?
      </p>
      {approved && (
        <p className="mt-2 text-[13px]" style={{ color: SLATE }}>
          คำขอนี้อนุมัติแล้ว — ยกเลิกได้ทันที ผู้อนุมัติจะได้รับอีเมลแจ้ง
        </p>
      )}
      <div className="mt-3">
        <ErrorNote>{error}</ErrorNote>
      </div>
      <div className="mt-5 flex justify-end gap-3">
        <button type="button" onClick={onClose} disabled={busy} className={BTN_SECONDARY}>
          ปิด
        </button>
        <button type="button" onClick={run} disabled={busy} className={BTN_DANGER} data-testid="ot-cancel-confirm">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <X size={16} />} ยกเลิกคำขอ
        </button>
      </div>
    </Modal>
  );
}
