"use client";

/**
 * ขอ Work from home (round 47) — "แบบฟอร์มขออนุญาตปฏิบัติงานแบบ WFH".
 * The count (same engine as leave, server re-checks), the approval path and
 * the latest requests are shown live. Three states: a new request; a
 * returned one (red banner, prefilled, ส่งใหม่ / ยกเลิกคำขอ); any other own
 * request read-only (ยกเลิกคำขอ while still pending).
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ChevronRight, Eye, Home, Info, Loader2, RotateCcw, Send } from "lucide-react";
import { BLUE, BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, FOCUS, INPUT, LINE, MUTED, NAVY, SLATE } from "../hr/hrUi";
import MySignaturePicker from "../MySignaturePicker";
import { saveMySignature } from "../offsite/SignatureConfirm";
import Dialog from "../../app/(protected)/dashboard/leave/settings/ui/Dialog";
import { ApprovalCard, CountSummary, PeriodInputs, Step, UnitTabs } from "../leave/RequestParts";
import { countLeave } from "@/lib/leave/countLeave";
import { formatLeaveAmount, leavePeriodText, thaiDateRange, thaiDateTime } from "@/lib/leave/format";
import { STATUS_CHIPS, STEP_LABELS, WITHDRAWABLE_STATUSES } from "@/lib/leave/flow";
import {
  WFH_ADDRESS_MAX,
  WFH_CONTACT_MAX,
  WFH_DETAIL_MAX,
  WFH_REASON_LABELS,
  WFH_REASON_PLACEHOLDERS,
  WFH_REASON_SHORT,
  WFH_REASON_TYPES,
  WFH_SUBJECT,
  WFH_UNIT_LABELS,
  wfhContacts,
} from "@/lib/wfh/rules";

const RED = "#B91C1C";
const UNIT_TABS = ["full_day", "half_day", "hourly"].map((unit) => ({ unit, label: WFH_UNIT_LABELS[unit] }));

function StatusChip({ status }) {
  const c = STATUS_CHIPS[status] || { label: status, bg: "#EEF2F7", color: "#475569" };
  return (
    <span className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: c.bg, color: c.color }} data-testid="wfh-status">
      {c.label}
    </span>
  );
}

export default function WfhRequestClient({ ctx }) {
  const router = useRouter();
  const { settings, holidays, approval, employee, editing, viewing } = ctx;
  const hoursPerDay = settings.hoursPerDay;
  const amount = (h, unit) => formatLeaveAmount(h, { unit, hoursPerDay });
  const src = editing || null;

  const [period, setPeriodState] = useState(() => ({
    unit: src?.unit || "full_day",
    startDate: src?.startDate || "",
    endDate: src?.endDate || "",
    halfDayPeriod: src?.halfDayPeriod || "morning",
    startTime: src?.startTime || "",
    endTime: src?.endTime || "",
  }));
  const setPeriod = (patch) => setPeriodState((p) => ({ ...p, ...patch }));
  const [reasonType, setReasonType] = useState(src?.reasonType || "sick");
  const [details, setDetails] = useState(() => ({ sick: "", still_ill: "", other: "", ...(src ? { [src.reasonType]: src.reasonDetail } : {}) }));
  const [workAddress, setWorkAddress] = useState(src ? src.workAddress : employee.address);
  const [contactPhone, setContactPhone] = useState(src ? src.contactPhone : employee.phone);
  const [contactLine, setContactLine] = useState(src?.contactLine || "");
  const [contactOther, setContactOther] = useState(src?.contactOther || "");
  const [sig, setSig] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawBusy, setWithdrawBusy] = useState(false);

  const { unit, startDate, endDate, halfDayPeriod, startTime, endTime } = period;
  const count = useMemo(() => {
    if (!startDate) return null;
    if (unit === "full_day" && !endDate) return null;
    if (unit === "hourly" && (!startTime || !endTime)) return null;
    return countLeave({ unit, startDate, endDate: unit === "full_day" ? endDate : startDate, halfDayPeriod, startTime, endTime }, { weeklyDaysOff: settings.weeklyDaysOff, holidays, hoursPerDay });
  }, [unit, startDate, endDate, halfDayPeriod, startTime, endTime, settings.weeklyDaysOff, holidays, hoursPerDay]);
  const counted = count && !count.error ? count : null;

  const reasonDetail = details[reasonType] || "";
  const signature = ctx.profileSignature || sig?.png || null;
  const blockedApprovers = approval.mode === "missing";
  const addressedTo = approval.mode === "auto" ? "ฝ่ายบุคคล" : approval.approvers[0]?.name || "";
  const anyContact = [contactPhone, contactLine, contactOther].some((c) => c.trim());

  const missing = [];
  if (!counted) missing.push("ช่วงวันที่");
  if (!reasonDetail.trim()) missing.push("รายละเอียดสาเหตุ");
  if (!workAddress.trim()) missing.push("ที่อยู่");
  if (!anyContact) missing.push("ช่องทางติดต่อ");
  if (!signature) missing.push("ลายเซ็น");
  const canSubmit = !missing.length && !blockedApprovers && !submitting;

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const body = {
        unit,
        startDate,
        endDate: unit === "full_day" ? endDate : startDate,
        halfDayPeriod: unit === "half_day" ? halfDayPeriod : undefined,
        startTime: unit === "hourly" ? startTime : undefined,
        endTime: unit === "hourly" ? endTime : undefined,
        reasonType,
        reasonDetail: reasonDetail.trim(),
        workAddress: workAddress.trim(),
        contactPhone: contactPhone.trim(),
        contactLine: contactLine.trim(),
        contactOther: contactOther.trim(),
        employeeSignature: ctx.profileSignature ? undefined : sig?.png,
      };
      const res = await fetch(editing ? `/api/wfh/${editing._id}/resubmit` : "/api/wfh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.message || "ส่งคำขอไม่สำเร็จ");
      if (!ctx.profileSignature && sig?.saveAsMine) await saveMySignature(sig.png).catch(() => {});
      router.push(`/dashboard/wfh?id=${j.request._id}`);
      router.refresh();
    } catch (e) {
      setError(e.message);
      setSubmitting(false);
    }
  }

  async function withdraw() {
    const target = editing || viewing;
    setWithdrawBusy(true);
    try {
      const res = await fetch(`/api/wfh/${target._id}/withdraw`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.message || "ยกเลิกคำขอไม่สำเร็จ");
      router.push(`/dashboard/wfh?id=${target._id}`);
      router.refresh();
    } catch (e) {
      setError(e.message);
      setWithdrawing(false);
      setWithdrawBusy(false);
    }
  }

  const right = (
    <aside className="space-y-4">
      <ApprovalCard approval={approval} note="ใช้ผู้อนุมัติชุดเดียวกับการลา (ตั้งค่าการลา › ผู้อนุมัติ)" />
      <MyWfhCard ctx={ctx} amount={amount} />
    </aside>
  );

  return (
    <div className="space-y-4" data-testid="wfh-page">
      <p className="inline-flex items-start gap-2 rounded-xl border px-3.5 py-2 text-[13px]" style={{ background: "#EFF5FF", borderColor: "#C9DBFF", color: "#0047C7" }}>
        <Info size={15} className="mt-0.5 shrink-0" aria-hidden /> ตามแบบฟอร์มขออนุญาตปฏิบัติงานแบบ WFH — ขั้นตอนอนุมัติเหมือนระบบลา แต่ไม่หักวันลา
      </p>
      {ctx.notice && (
        <div role="status" className="flex items-start gap-2 rounded-2xl px-4 py-3 text-[14px]" style={{ background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E" }}>
          <Info size={18} className="mt-0.5 shrink-0" aria-hidden /> {ctx.notice} — ฟอร์มด้านล่างเป็นคำขอใหม่
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          {viewing ? (
            <ViewCard r={viewing} amount={amount} onWithdraw={() => setWithdrawing(true)} error={error} />
          ) : (
            <>
              {editing && (
                <section className="rounded-[18px] p-5" style={{ border: "1px solid #FECACA", background: "#FFFBFB" }} data-testid="wfh-returned-banner">
                  <h2 className="flex items-center gap-2 text-[16px] font-bold" style={{ color: RED }}>
                    <AlertTriangle size={20} aria-hidden /> ส่งกลับให้แก้ไข
                  </h2>
                  {editing.returnInfo && (
                    <div className="mt-2 text-[14px]" style={{ color: NAVY }}>
                      <p>
                        {editing.returnInfo.byName || "-"} ({STEP_LABELS[editing.returnInfo.step] || STEP_LABELS[1]}) · {editing.returnInfo.at ? thaiDateTime(editing.returnInfo.at) : "-"}
                      </p>
                      <p>เหตุผล: {editing.returnInfo.reason || "-"}</p>
                    </div>
                  )}
                  <p className="mt-2 text-[13px]" style={{ color: SLATE }}>แก้ไขฟอร์มด้านล่างแล้วกด “ส่งใหม่” — คำขอจะเริ่มอนุมัติใหม่ตั้งแต่ขั้นผู้อนุมัติ · หรือ “ยกเลิกคำขอ” ถ้าไม่ต้องการแล้ว</p>
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => setWithdrawing(true)} className={BTN_SECONDARY} data-testid="wfh-withdraw">ยกเลิกคำขอ</button>
                    <button type="button" onClick={submit} disabled={!canSubmit} className={BTN_PRIMARY} data-testid="wfh-resubmit-top">
                      {submitting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Check size={16} aria-hidden />} ส่งใหม่
                    </button>
                  </div>
                </section>
              )}

              <section className="rounded-[18px] bg-white p-5 md:p-6" style={{ border: `1px solid ${LINE}` }} data-testid="wfh-form">
                <h2 className="text-[20px] font-bold" style={{ color: NAVY }}>แบบฟอร์มขออนุญาตปฏิบัติงานแบบ WFH</h2>
                <p className="mt-0.5 text-[13px]" style={{ color: SLATE }}>ระบบเติมชื่อ ตำแหน่ง แผนก และ “เรียน” (ผู้อนุมัติ 1) ให้อัตโนมัติ</p>

                <Step title="1. ช่วงวันที่และเวลา">
                  <UnitTabs p="wfh" tabs={UNIT_TABS} unit={unit} onChange={(u) => setPeriod({ unit: u })} ariaLabel="รูปแบบ" />
                  <PeriodInputs p="wfh" v={period} set={setPeriod} settings={settings} />
                  <CountSummary p="wfh" label="รวมเป็น" emptyText={`เลือก${unit === "hourly" ? "วันที่และเวลา" : "วันที่"}เพื่อคำนวณ`} v={period} count={count} amount={amount}>
                    {counted && <p>นับเฉพาะวันทำงาน — ไม่นับวันหยุดประจำสัปดาห์และวันหยุดในแท็บวันหยุด</p>}
                  </CountSummary>
                </Step>

                <Step title="2. สาเหตุเนื่องจาก">
                  <div role="radiogroup" aria-label="สาเหตุ" className="space-y-2.5">
                    {WFH_REASON_TYPES.map((t) => {
                      const on = reasonType === t;
                      return (
                        <div
                          key={t}
                          className="flex flex-col gap-2 rounded-xl p-3 sm:flex-row sm:items-center"
                          style={{ border: `${on ? 2 : 1}px solid ${on ? BLUE : "#D6E0F0"}`, background: on ? "#F0F5FF" : "#fff", margin: on ? 0 : 1 }}
                          data-testid="wfh-reason-card"
                          data-type={t}
                          data-selected={on ? "1" : "0"}
                        >
                          <button type="button" role="radio" aria-checked={on} onClick={() => setReasonType(t)} className={`flex min-h-[44px] shrink-0 items-center gap-2.5 text-left text-[14px] ${FOCUS}`} style={{ color: on ? BLUE : NAVY, fontWeight: on ? 700 : 500 }}>
                            <span className="grid h-5 w-5 place-items-center rounded-full" style={{ border: `2px solid ${on ? BLUE : "#94A3B8"}` }}>
                              {on && <span className="h-2.5 w-2.5 rounded-full" style={{ background: BLUE }} />}
                            </span>
                            {WFH_REASON_LABELS[t].replace(/…$/, "")}
                          </button>
                          <input
                            value={details[t]}
                            onChange={(e) => setDetails((d) => ({ ...d, [t]: e.target.value }))}
                            disabled={!on}
                            maxLength={WFH_DETAIL_MAX}
                            placeholder={WFH_REASON_PLACEHOLDERS[t]}
                            aria-label={`รายละเอียด: ${WFH_REASON_SHORT[t]}`}
                            className={`${INPUT} sm:flex-1 disabled:bg-[#F1F4F8]`}
                            data-testid={`wfh-reason-${t}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </Step>

                <Step title="3. ปฏิบัติงานแบบ WFH ณ ที่อยู่">
                  <div className="relative xl:max-w-[640px]">
                    <Home size={17} className="pointer-events-none absolute left-3 top-3" style={{ color: MUTED }} aria-hidden />
                    <textarea value={workAddress} onChange={(e) => setWorkAddress(e.target.value)} rows={2} maxLength={WFH_ADDRESS_MAX} aria-label="ที่อยู่ที่ปฏิบัติงาน" className={`${INPUT} h-auto py-2.5 pl-10`} data-testid="wfh-address" />
                  </div>
                  <p className="mt-1 text-[12px]" style={{ color: MUTED }}>เติมจากที่อยู่ในข้อมูลพนักงาน (ถ้ามี) แก้ได้</p>
                </Step>

                <Step title="4. ช่องทางติดต่อ ประสานงาน รายงานความคืบหน้า">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {[
                      ["wfh-phone", "ทางโทรศัพท์หมายเลข", contactPhone, setContactPhone],
                      ["wfh-line", "Line", contactLine, setContactLine],
                      ["wfh-other", "ช่องทางอื่นๆ", contactOther, setContactOther],
                    ].map(([id, label, value, set]) => (
                      <div key={id}>
                        <label htmlFor={id} className="mb-1 block text-[13px] font-medium" style={{ color: SLATE }}>{label}</label>
                        <input id={id} value={value} onChange={(e) => set(e.target.value)} maxLength={WFH_CONTACT_MAX} className={INPUT} data-testid={id} />
                      </div>
                    ))}
                  </div>
                  <p className="mt-1 text-[12px]" style={{ color: anyContact ? MUTED : RED }}>ต้องกรอกอย่างน้อย 1 ช่องทาง</p>
                </Step>

                <div className="mt-6 border-t pt-5" style={{ borderColor: LINE }}>
                  {error && (
                    <p role="alert" className="mb-3 rounded-xl px-4 py-2.5 text-[14px] font-medium" style={{ background: "#FEF2F2", color: RED, border: "1px solid #FECACA" }} data-testid="wfh-error">
                      {error}
                    </p>
                  )}
                  {blockedApprovers && (
                    <p role="alert" className="mb-3 rounded-xl px-4 py-2.5 text-[14px] font-medium" style={{ background: "#FEF2F2", color: RED, border: "1px solid #FECACA" }}>
                      ยังไม่ได้กำหนดผู้อนุมัติ — ติดต่อฝ่ายบุคคล
                    </p>
                  )}
                  <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                    <div className="min-w-0">
                      {ctx.profileSignature ? (
                        <div className="flex items-center gap-3" data-testid="wfh-profile-signature">
                          <span className="grid h-[52px] w-[110px] shrink-0 place-items-center rounded-xl bg-white p-1" style={{ border: `1px solid ${LINE}` }}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={ctx.profileSignature} alt="ลายเซ็นของฉัน" className="max-h-full max-w-full" />
                          </span>
                          <span>
                            <span className="block text-[14px] font-semibold" style={{ color: NAVY }}>ลงชื่อด้วยลายเซ็นในโปรไฟล์</span>
                            <span className="block text-[12px]" style={{ color: SLATE }}>“จึงเรียนมาเพื่อโปรดพิจารณาอนุญาต”</span>
                          </span>
                        </div>
                      ) : (
                        <MySignaturePicker label="ลายเซ็นผู้ขอ" onChange={setSig} />
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-2">
                      <button type="button" onClick={() => setPreview(true)} className={BTN_SECONDARY} data-testid="wfh-preview">
                        <Eye size={16} aria-hidden /> ดูตัวอย่างแบบฟอร์ม
                      </button>
                      <button type="button" onClick={submit} disabled={!canSubmit} className={BTN_PRIMARY} data-testid="wfh-submit" title={missing.length ? `ยังขาด: ${missing.join(", ")}` : undefined}>
                        {submitting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : editing ? <RotateCcw size={16} aria-hidden /> : <Send size={16} aria-hidden />}
                        {editing ? "ส่งใหม่" : "ส่งคำขอ WFH"}
                      </button>
                    </div>
                  </div>
                  {missing.length > 0 && !submitting && <p className="mt-2 text-right text-[12px]" style={{ color: MUTED }} data-testid="wfh-missing">ยังขาด: {missing.join(", ")}</p>}
                </div>
              </section>
            </>
          )}
        </div>
        {right}
      </div>

      {preview && (
        <Dialog title="ตัวอย่างแบบฟอร์ม WFH" onClose={() => setPreview(false)} width={560} testid="wfh-preview-dialog" footer={<button type="button" onClick={() => setPreview(false)} className={BTN_SECONDARY}>ปิด</button>}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
            {[
              ["เรื่อง", WFH_SUBJECT],
              ["เรียน", addressedTo || "-"],
              ["ข้าพเจ้า", employee.name],
              ["ตำแหน่ง", employee.position || "-"],
              ["แผนก", employee.department || "-"],
              ["ช่วงเวลา", startDate ? leavePeriodText({ startDate, endDate: unit === "full_day" ? endDate || startDate : startDate, unit, halfDayPeriod, startTime, endTime }) : "-"],
              ["จำนวน", counted ? amount(counted.totalHours, unit) : "-"],
              ["สาเหตุ", `${WFH_REASON_SHORT[reasonType]}${reasonDetail.trim() ? `: ${reasonDetail.trim()}` : ""}`],
              ["ณ ที่อยู่", workAddress.trim() || "-"],
              ["ช่องทางติดต่อ", wfhContacts({ contactPhone, contactLine, contactOther }).map(([k, v]) => `${k}: ${v}`).join(" · ") || "-"],
            ].map(([k, v]) => (
              <div key={k} className="contents">
                <dt style={{ color: SLATE }}>{k}</dt>
                <dd className="min-w-0 break-words" style={{ color: NAVY }}>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-[12px]" style={{ color: MUTED }}>แบบฟอร์มฉบับเต็มจะเปิดใช้ในรอบถัดไป</p>
        </Dialog>
      )}

      {withdrawing && (
        <Dialog
          title="ยกเลิกคำขอ"
          onClose={() => !withdrawBusy && setWithdrawing(false)}
          testid="wfh-withdraw-dialog"
          footer={
            <>
              <button type="button" onClick={() => setWithdrawing(false)} disabled={withdrawBusy} className={BTN_SECONDARY}>ปิด</button>
              <button type="button" onClick={withdraw} disabled={withdrawBusy} className={BTN_DANGER} data-testid="wfh-withdraw-confirm">
                {withdrawBusy && <Loader2 size={15} className="animate-spin" aria-hidden />} ยกเลิกคำขอ
              </button>
            </>
          }
        >
          <p className="text-[14px]" style={{ color: NAVY }}>ยกเลิกคำขอ Work from home นี้? คำขอจะเปลี่ยนเป็น “ยกเลิกแล้ว” และไม่ต้องมีผู้อนุมัติ</p>
        </Dialog>
      )}
    </div>
  );
}

/** A pending / decided own request, read-only. */
function ViewCard({ r, amount, onWithdraw, error }) {
  const rows = [
    ["รูปแบบ", WFH_UNIT_LABELS[r.unit] || "-"],
    ["ช่วงเวลา", leavePeriodText(r)],
    ["จำนวน", amount(r.totalHours, r.unit)],
    ["สาเหตุ", `${WFH_REASON_SHORT[r.reasonType] || "-"}: ${r.reasonDetail}`],
    ["ณ ที่อยู่", r.workAddress || "-"],
    ["ช่องทางติดต่อ", wfhContacts(r).map(([k, v]) => `${k}: ${v}`).join("\n") || "-"],
    ["เรียน", r.addressedTo || "-"],
  ];
  if (r.step1?.decision === "approved" || r.step1?.auto) rows.push(["ขั้นผู้อนุมัติ", r.step1.auto ? "อนุมัติอัตโนมัติ" : `${r.step1.name} อนุมัติ · ${thaiDateTime(r.step1.at)}`]);
  if (r.hr?.decision === "approved") rows.push(["ฝ่ายบุคคล", `${r.hr.name} อนุมัติ · ${thaiDateTime(r.hr.at)}`]);
  return (
    <section className="rounded-[18px] bg-white p-5 md:p-6" style={{ border: `1px solid ${LINE}` }} data-testid="wfh-view">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-bold" style={{ color: NAVY }}>คำขอ Work from home</h2>
          <p className="mt-0.5 text-[13px]" style={{ color: SLATE }}>{WFH_SUBJECT}</p>
        </div>
        <StatusChip status={r.status} />
      </div>
      <dl className="mt-5 overflow-hidden rounded-2xl" style={{ border: `1px solid ${LINE}` }}>
        {rows.map(([k, v], i) => (
          <div key={k} className="grid gap-1 px-4 py-3 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-4" style={{ background: i % 2 === 0 ? "#F8FAFD" : "#fff" }}>
            <dt className="text-[13px]" style={{ color: SLATE }}>{k}</dt>
            <dd className="whitespace-pre-line break-words text-[14px]" style={{ color: NAVY }}>{v}</dd>
          </div>
        ))}
      </dl>
      {error && <p role="alert" className="mt-3 text-[14px] font-medium" style={{ color: RED }}>{error}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Link href={`/dashboard/wfh/${r._id}`} className={BTN_SECONDARY} data-testid="wfh-view-form">ดูแบบฟอร์ม WFH</Link>
        <Link href="/dashboard/wfh" className={BTN_SECONDARY}>ขอ WFH ใหม่</Link>
        {WITHDRAWABLE_STATUSES.includes(r.status) && (
          <button type="button" onClick={onWithdraw} className={BTN_SECONDARY} data-testid="wfh-withdraw">ยกเลิกคำขอ</button>
        )}
      </div>
    </section>
  );
}

/** คำขอ WFH ของฉัน: the latest five, newest first. */
function MyWfhCard({ ctx, amount }) {
  const current = ctx.editing?._id || ctx.viewing?._id || null;
  return (
    <section className="rounded-[18px] bg-white p-5" style={{ border: `1px solid ${LINE}` }} data-testid="wfh-mine">
      <h3 className="mb-3 text-[16px] font-bold" style={{ color: NAVY }}>คำขอ WFH ของฉัน</h3>
      {!ctx.mine.length ? (
        <p className="text-[13px]" style={{ color: SLATE }}>ยังไม่มีคำขอ</p>
      ) : (
        <ul className="space-y-2">
          {ctx.mine.map((r) => (
            <li key={r._id}>
              <Link
                href={`/dashboard/wfh/${r._id}`}
                className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-3 ${FOCUS}`}
                style={{ border: `${r._id === current ? 2 : 1}px solid ${r._id === current ? BLUE : LINE}`, margin: r._id === current ? 0 : 1 }}
                data-testid="wfh-mine-row"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold" style={{ color: NAVY }}>{thaiDateRange(r.startDate, r.endDate)}</span>
                  <span className="block text-[12px]" style={{ color: SLATE }}>{amount(r.totalHours, r.unit)} · {WFH_REASON_SHORT[r.reasonType] || "-"}</span>
                </span>
                <StatusChip status={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/dashboard/wfh/history" className="mt-3 inline-flex min-h-[40px] items-center gap-1 text-[13px] font-semibold" style={{ color: BLUE }} data-testid="wfh-all">
        ดูทั้งหมด <ChevronRight size={15} aria-hidden />
      </Link>
    </section>
  );
}
