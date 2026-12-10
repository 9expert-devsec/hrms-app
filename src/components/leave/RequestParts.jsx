"use client";

/**
 * Form pieces shared by ขอลา (LeaveRequestClient) and ขอ Work from home
 * (round 47) — moved, markup unchanged, out of LeaveRequestClient. `p` is the
 * id / data-testid prefix ("leave" keeps the leave page's ids as they were).
 */
import { useMemo } from "react";
import { Info, Zap } from "lucide-react";
import { BLUE, FOCUS, INPUT, LINE, MUTED, NAVY, SLATE } from "../hr/hrUi";
import PersonAvatar from "../PersonAvatar";
import ThaiDatePicker from "../ThaiDatePicker";
import { calendarDays } from "@/lib/leave/countLeave";
import { thaiDateShort } from "@/lib/leave/format";

const RED = "#B91C1C";

/** "06:00" … "22:00" every 30 minutes (A2). */
export const TIMES = Array.from({ length: 33 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

export function Step({ title, children }) {
  return (
    <div className="mt-6">
      <h3 className="mb-3 text-[15px] font-bold" style={{ color: NAVY }}>{title}</h3>
      {children}
    </div>
  );
}

export function DateField({ id, label, value, onChange, min, max, testid }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[13px] font-medium" style={{ color: SLATE }}>{label}</label>
      <ThaiDatePicker id={id} value={value} min={min} max={max} onChange={onChange} testid={testid} />
    </div>
  );
}

export function TimeField({ id, label, value, onChange, testid }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[13px] font-medium" style={{ color: SLATE }}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT} data-testid={testid}>
        <option value="">--:--</option>
        {TIMES.map((t) => (
          <option key={t} value={t}>{t}</option>
        ))}
      </select>
    </div>
  );
}

/** เต็มวัน | ครึ่งวัน | (รายชั่วโมง / ช่วงเวลา) — `tabs`: [{ unit, label }]; `isAllowed(unit)`. */
export function UnitTabs({ p, tabs, unit, onChange, isAllowed = () => true, ariaLabel }) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="inline-flex flex-wrap gap-1 rounded-xl p-1" style={{ background: "#EEF2F8" }}>
      {tabs.map((u) => {
        const ok = isAllowed(u.unit);
        const on = unit === u.unit;
        return (
          <button
            key={u.unit}
            type="button"
            role="tab"
            aria-selected={on}
            disabled={!ok}
            onClick={() => onChange(u.unit)}
            className={`min-h-[40px] rounded-[9px] px-5 text-[14px] font-medium disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS}`}
            style={on ? { background: "#FFFFFF", color: NAVY, fontWeight: 700, boxShadow: "0 1px 3px rgba(13,27,42,0.12)" } : { color: SLATE }}
            data-testid={`${p}-unit`}
            data-unit={u.unit}
          >
            {u.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The date / half-day / time inputs for a unit. `v`: { unit, startDate,
 * endDate, halfDayPeriod, startTime, endTime }; `set(patch)`.
 */
export function PeriodInputs({ p, v, set, settings, max }) {
  const { unit, startDate, endDate, halfDayPeriod, startTime, endTime } = v;
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:max-w-[640px]">
      <DateField
        id={`${p}-start`}
        label={unit === "full_day" ? "ตั้งแต่วันที่" : "วันที่"}
        value={startDate}
        max={max}
        onChange={(d) => set({ startDate: d, ...(unit === "full_day" && (!endDate || endDate < d) ? { endDate: d } : {}) })}
        testid={`${p}-start`}
      />
      {unit === "full_day" && <DateField id={`${p}-end`} label="ถึงวันที่" value={endDate} min={startDate || undefined} max={max} onChange={(d) => set({ endDate: d })} testid={`${p}-end`} />}
      {unit === "half_day" && (
        <div>
          <span className="mb-1 block text-[13px] font-medium" style={{ color: SLATE }}>ช่วง</span>
          <div className="flex gap-2" role="radiogroup" aria-label="ช่วงครึ่งวัน">
            {[["morning", "เช้า", settings.halfDayMorning], ["afternoon", "บ่าย", settings.halfDayAfternoon]].map(([per, label, range]) => (
              <button
                key={per}
                type="button"
                role="radio"
                aria-checked={halfDayPeriod === per}
                onClick={() => set({ halfDayPeriod: per })}
                className={`min-h-[44px] flex-1 rounded-xl px-3 text-[14px] ${FOCUS}`}
                style={halfDayPeriod === per ? { border: `2px solid ${BLUE}`, background: "#F0F5FF", color: BLUE, fontWeight: 600 } : { border: "1px solid #D6E0F0", color: NAVY }}
                data-testid={`${p}-half`}
                data-period={per}
              >
                {label} <span className="text-[12px] font-normal" style={{ color: SLATE }}>{range}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {unit === "hourly" && (
        <div className="grid grid-cols-2 gap-2">
          <TimeField id={`${p}-from`} label="เวลาเริ่ม" value={startTime} onChange={(t) => set({ startTime: t })} testid={`${p}-time-start`} />
          <TimeField id={`${p}-to`} label="ถึงเวลา" value={endTime} onChange={(t) => set({ endTime: t })} testid={`${p}-time-end`} />
        </div>
      )}
    </div>
  );
}

/**
 * The light-blue count box: the big blue amount, the selected / excluded
 * days with reasons; `children` adds lines (leave: the quota line).
 */
export function CountSummary({ p, label, emptyText, v, count, amount, children }) {
  const counted = count && !count.error ? count : null;
  const { unit, startDate, endDate, halfDayPeriod, startTime, endTime } = v;
  const excludedGroups = useMemo(() => {
    const groups = [];
    for (const x of counted?.excluded || []) {
      const g = groups.find((y) => y.reason === x.reason);
      if (g) g.dates.push(x.date);
      else groups.push({ reason: x.reason, dates: [x.date] });
    }
    return groups;
  }, [counted]);
  return (
    <div className="mt-4 flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:gap-6" style={{ background: "#F0F5FF", border: "1px solid #D5E3FF" }} data-testid={`${p}-summary`}>
      <div className="shrink-0">
        <p className="text-[12px]" style={{ color: SLATE }}>{label}</p>
        <p className="text-[28px] font-bold leading-tight" style={{ color: BLUE }} data-testid={`${p}-total`} data-hours={counted ? counted.totalHours : ""}>
          {counted ? amount(counted.totalHours, unit) : "–"}
        </p>
      </div>
      <div className="min-w-0 space-y-1 text-[13px]" style={{ color: SLATE }}>
        {!count && <p>{emptyText}</p>}
        {count?.error && <p className="font-medium" style={{ color: RED }} role="alert" data-testid={`${p}-count-error`}>{count.error}</p>}
        {counted && unit === "full_day" && (
          <p className="font-semibold" style={{ color: NAVY }} data-testid={`${p}-selected-line`}>
            เลือกไว้ {calendarDays(startDate, endDate)} วัน · ไม่นับวันหยุด {counted.excluded.length} วัน
          </p>
        )}
        {counted && unit !== "full_day" && (
          <p className="font-semibold" style={{ color: NAVY }}>
            {unit === "half_day" ? `ครึ่งวัน${halfDayPeriod === "afternoon" ? "บ่าย" : "เช้า"}` : `${startTime}–${endTime}`} · {thaiDateShort(startDate)}
          </p>
        )}
        {excludedGroups.map((g) => (
          <p key={g.reason} data-testid={`${p}-excluded-line`}>
            {g.dates.map((d) => thaiDateShort(d, { weekday: true }).replace(/ \d{4}$/, "")).join(" · ")} — {g.reason}
          </p>
        ))}
        {children}
      </div>
    </div>
  );
}

function PersonRow({ person, label }) {
  return (
    <div className="flex items-center gap-3" data-testid="leave-approver-row">
      <PersonAvatar src={person.photoUrl} crop={person.photoCrop} name={person.name} size={36} />
      <div className="min-w-0">
        <p className="truncate text-[14px] font-semibold" style={{ color: NAVY }}>{person.name}</p>
        <p className="text-[12px]" style={{ color: SLATE }}>{label}</p>
      </div>
    </div>
  );
}

/** ลำดับการอนุมัติ: approver (1)/(2) or auto-approve, then the HR signer(s). `note`: an extra grey line (WFH). */
export function ApprovalCard({ approval, note = null }) {
  const { mode, approvers, hrSigners } = approval;
  return (
    <section className="rounded-[18px] bg-white p-5" style={{ border: `1px solid ${LINE}` }} data-testid="leave-approval" data-mode={mode}>
      <h3 className="mb-3 text-[16px] font-bold" style={{ color: NAVY }}>ลำดับการอนุมัติ</h3>
      <div className="space-y-3">
        {mode === "auto" && (
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "#FEF3C7", color: "#92400E" }}><Zap size={17} aria-hidden /></span>
            <p className="text-[14px] font-semibold" style={{ color: NAVY }}>อนุมัติอัตโนมัติ — ส่งตรงถึงฝ่ายบุคคล</p>
          </div>
        )}
        {mode === "missing" && (
          <p className="rounded-xl px-3 py-2.5 text-[13px] font-medium" style={{ background: "#FEF2F2", color: RED }}>ยังไม่ได้กำหนดผู้อนุมัติ — ติดต่อฝ่ายบุคคล</p>
        )}
        {approvers.map((person, i) => (
          <PersonRow key={person._id} person={person} label={`ผู้อนุมัติ (${i + 1})`} />
        ))}
        {mode === "either" && (
          <p className="flex items-start gap-2 rounded-xl px-3 py-2.5 text-[12px]" style={{ background: "#F5F7FB", color: SLATE }}>
            <Info size={15} className="mt-0.5 shrink-0" aria-hidden />
            คนใดคนหนึ่งอนุมัติได้ — อีกคนกด “รับทราบ” ภายหลัง และไม่ต้องรอก่อนส่งต่อ HR
          </p>
        )}
        <div className="flex items-center gap-3 pt-1">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[12px] font-bold" style={{ background: "#DCE6F7", color: BLUE }}>HR</span>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold" style={{ color: NAVY }}>ฝ่ายบุคคล</p>
            <p className="text-[12px]" style={{ color: SLATE }} data-testid="leave-hr-signer">
              {hrSigners.length ? `ผู้ลงนาม: ${hrSigners.join(", ")}` : "ยังไม่ได้กำหนดผู้ลงนาม"}
            </p>
          </div>
        </div>
        {note && <p className="text-[12px]" style={{ color: MUTED }} data-testid="approval-note">{note}</p>}
      </div>
    </section>
  );
}
