"use client";

/**
 * แก้ไขคำขอ — amend a SENT off-site request (round 46): the creator, HR
 * (offsite_hr) or superadmin, in AMEND_STATUSES. Draft / returned requests
 * keep the original OffsiteForm (C0).
 *
 *   ข้อมูลงาน (C1)  — editable without re-signing; a changed field is amber
 *                    with "เดิม: …" under it
 *   สมาชิก          — add / remove (undo) / duty (C5) / leader; any member-set
 *                    or leader change means every approver signs again
 *   ผลของการแก้ไข   — the change lines (changeSummaryLines), what happens
 *                    next, the reason (required for a member change, C4)
 * The diff is offsiteRules.diffAmend — the same one the server applies.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Crown, Loader2, Lock, Mail, Plus, Search, Undo2, UserPlus, X } from "lucide-react";
import { employeeDisplayName, employeeNameEn, employeeNameSearchText } from "@/lib/employeeName";
import {
  AMEND_REASON_MAX,
  AMEND_STALE_MESSAGE,
  MAX_MEMBERS,
  OFFSITE_FIELD_LABELS,
  TRAVEL_MODES,
  TRAVEL_MODE_LABELS,
  amendNeedsResign,
  amendReasonRequired,
  amendValueText,
  changeSummaryLines,
  diffAmend,
  normalizeTravelModes,
  offsiteVersion,
  validateOffsiteInput,
  workDateInput,
} from "@/lib/offsiteRules";
import PersonAvatar from "../PersonAvatar";
import { CARD, INPUT_STYLE, INPUT_ERROR, NAVY, SLATE, BLUE, Button, ErrorBox, StatusChip, api } from "./ui";

const AMBER = { border: "1px solid #F59E0B", background: "#FFFBEB" };

function detailsOf(r) {
  return {
    jobName: r.jobName || "",
    workDate: workDateInput(r.workDate),
    startTime: r.startTime || "",
    endTime: r.endTime || "",
    placeName: r.placeName || "",
    address: r.address || "",
    travelMode: normalizeTravelModes(r.travelMode),
    description: r.description || "",
    note: r.note || "",
  };
}

const Pill = ({ bg, fg, children, testid }) => (
  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: bg, color: fg }} data-testid={testid}>
    {children}
  </span>
);

/** "เดิม: …" under a changed field. */
function OldValue({ field, value }) {
  const text = amendValueText(field, value) ?? (String(value || "").length > 80 ? `${String(value).slice(0, 80)}…` : String(value || "-"));
  return (
    <p className="mt-1 text-xs" style={{ color: "#B45309" }} data-testid={`old-${field}`}>
      เดิม: {text}
    </p>
  );
}

export default function OffsiteAmendForm({ request }) {
  const router = useRouter();
  const original = useMemo(() => detailsOf(request), [request]);
  const [form, setForm] = useState(() => ({ ...detailsOf(request), leader: request.leader || "" }));
  const [rows, setRows] = useState(() =>
    request.members.map((m) => ({ employee: m.employee, name: m.nameSnapshot, duty: m.duty || "", status: m.status, isNew: false, removed: false }))
  );
  const [employees, setEmployees] = useState([]);
  const [picker, setPicker] = useState(false);
  const [q, setQ] = useState("");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [serverErrors, setServerErrors] = useState({});
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    api("/api/offsite/employees")
      .then((j) => setEmployees(j.items || []))
      .catch((e) => setError(e.message));
  }, []);

  const active = rows.filter((m) => !m.removed);
  const before = useMemo(
    () => ({ ...original, leader: request.leader || "", members: request.members.map((m) => ({ employee: m.employee, duty: m.duty, name: m.nameSnapshot })) }),
    [original, request]
  );
  const after = { ...form, members: active.map((m) => ({ employee: m.employee, duty: m.duty, name: m.name })) };
  const diff = diffAmend(before, after);
  const resign = amendNeedsResign(diff);
  const reasonNeeded = amendReasonRequired(diff);
  const detailLines = changeSummaryLines({ ...diff, membersAdded: [], membersRemoved: [] });
  const validation = validateOffsiteInput({ ...form, members: active.map(({ employee, duty }) => ({ employee, duty })) }, { creatorId: request.createdBy });
  const errors = tried ? { ...validation.errors, ...serverErrors } : serverErrors;
  const reasonError = (tried && reasonNeeded && !reason.trim()) || serverErrors.reason ? serverErrors.reason || "กรุณาระบุเหตุผลการแก้ไข (จำเป็นเมื่อเปลี่ยนสมาชิก)" : "";

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const changed = (k) => diff.fields.includes(k);
  const fieldStyle = (k) => (errors[k] ? INPUT_ERROR : changed(k) ? { ...INPUT_STYLE, ...AMBER } : INPUT_STYLE);
  const toggleTravel = (mode) => {
    const on = new Set(form.travelMode);
    if (!on.delete(mode)) on.add(mode);
    set({ travelMode: normalizeTravelModes([...on]) });
  };

  const chosen = new Set(rows.map((m) => m.employee));
  const results = useMemo(() => {
    const kw = q.trim().toLowerCase();
    if (!kw) return [];
    return employees.filter((e) => !chosen.has(e._id) && `${employeeNameSearchText(e)} ${e.empAutoId || ""}`.includes(kw)).slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, employees, rows]);
  const full = active.length >= MAX_MEMBERS;

  const addMember = (e) => {
    if (full) return;
    setRows((rs) => [...rs, { employee: e._id, name: employeeDisplayName(e), duty: "", status: "invited", isNew: true, removed: false }]);
    setQ("");
    setPicker(false);
  };
  const removeRow = (id) => {
    setRows((rs) => rs.flatMap((m) => (m.employee !== id ? [m] : m.isNew ? [] : [{ ...m, removed: true }])));
    if (form.leader === id) set({ leader: "" });
  };
  const undoRemove = (id) => setRows((rs) => rs.map((m) => (m.employee === id ? { ...m, removed: false } : m)));
  const setDuty = (id, duty) => setRows((rs) => rs.map((m) => (m.employee === id ? { ...m, duty } : m)));

  const approverName = (n, fallback) => request.approvals.find((a) => a.step === n)?.approverName || fallback;
  const leaderName = active.find((m) => m.employee === form.leader)?.name || "—";

  const save = async (confirmed = false) => {
    setTried(true);
    setError("");
    setServerErrors({});
    if (!diff.changed) return;
    if (Object.keys(validation.errors).length) {
      setError("กรุณากรอกข้อมูลให้ครบถ้วน");
      return;
    }
    if (reasonNeeded && !reason.trim()) return;
    if (resign && request.status === "approved" && !confirmed) {
      setConfirm(true);
      return;
    }
    setConfirm(false);
    setBusy(true);
    try {
      await api(`/api/offsite/requests/${request._id}`, {
        method: "PATCH",
        body: {
          action: "amend",
          ...form,
          members: active.map(({ employee, duty }) => ({ employee, duty })),
          reason: reason.trim(),
          revision: request.revision,
          version: offsiteVersion(request),
        },
      });
      router.push(`/dashboard/offsite/${request._id}`);
      router.refresh();
    } catch (e) {
      setServerErrors(e.body?.errors || {});
      setError(e.status === 409 ? `${e.message === AMEND_STALE_MESSAGE ? e.message : `${AMEND_STALE_MESSAGE} — ${e.message}`}` : e.message);
      setBusy(false);
    }
  };

  const actions = (
    <div className="flex gap-3">
      <Button variant="secondary" onClick={() => router.push(`/dashboard/offsite/${request._id}`)} disabled={busy} className="min-h-[44px] flex-1 lg:flex-none">
        ยกเลิก
      </Button>
      <Button onClick={() => save(false)} disabled={busy || !diff.changed} className="min-h-[44px] flex-[2] lg:flex-1" data-testid="amend-save">
        {busy ? <Loader2 size={14} className="animate-spin" /> : resign ? <Mail size={15} /> : null}
        {resign ? "บันทึกและขอลงนามใหม่" : "บันทึกการแก้ไข"}
      </Button>
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 pb-28 md:px-6 lg:pb-6" data-testid="amend-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={`/dashboard/offsite/${request._id}`} className="touch-44 inline-flex items-center gap-1 text-sm" style={{ color: SLATE }}>
          <ArrowLeft size={14} /> กลับ
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full border bg-white px-3 py-1.5 text-xs" style={{ borderColor: "#E2E8F0", color: SLATE }} data-testid="amend-who">
          <Lock size={13} /> แก้ไขได้: ผู้สร้างคำขอ · HR · superadmin
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <h1 style={{ color: NAVY, fontSize: "1.35rem", fontWeight: 700 }}>แก้ไขคำขอ {request.docNo || ""}</h1>
        <StatusChip status={request.status} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="min-w-0 space-y-5">
          {/* ── ข้อมูลงาน (C1) ───────────────────── */}
          <section className="space-y-4 p-5 md:p-6" style={CARD} data-testid="amend-details">
            <div className="flex flex-wrap items-center gap-2">
              <h2 style={{ color: NAVY, fontWeight: 700 }}>ข้อมูลงาน</h2>
              <Pill bg="#DCFCE7" fg="#166534">แก้ได้โดยไม่ต้องลงนามใหม่</Pill>
            </div>
            <Field label={OFFSITE_FIELD_LABELS.jobName} k="jobName" errors={errors} changed={changed("jobName")} old={original.jobName}>
              <input style={fieldStyle("jobName")} value={form.jobName} onChange={(e) => set({ jobName: e.target.value })} data-testid="f-jobName" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={OFFSITE_FIELD_LABELS.workDate} k="workDate" errors={errors} changed={changed("workDate")} old={original.workDate}>
                <input type="date" style={fieldStyle("workDate")} value={form.workDate} onChange={(e) => set({ workDate: e.target.value })} data-testid="f-workDate" />
              </Field>
              <Field label={OFFSITE_FIELD_LABELS.startTime} k="startTime" errors={errors} changed={changed("startTime")} old={original.startTime}>
                <input type="time" style={fieldStyle("startTime")} value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} />
              </Field>
              <Field label={OFFSITE_FIELD_LABELS.endTime} k="endTime" errors={errors} changed={changed("endTime")} old={original.endTime}>
                <input type="time" style={fieldStyle("endTime")} value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={OFFSITE_FIELD_LABELS.placeName} k="placeName" errors={errors} changed={changed("placeName")} old={original.placeName}>
                <input style={fieldStyle("placeName")} value={form.placeName} onChange={(e) => set({ placeName: e.target.value })} data-testid="f-placeName" />
              </Field>
              <Field label={OFFSITE_FIELD_LABELS.address} k="address" errors={errors} changed={changed("address")} old={original.address}>
                <input style={fieldStyle("address")} value={form.address} onChange={(e) => set({ address: e.target.value })} />
              </Field>
            </div>
            <fieldset className="rounded-xl" style={changed("travelMode") ? { ...AMBER, padding: 10 } : undefined}>
              <legend className="mb-1 text-sm font-medium" style={{ color: NAVY }}>
                {OFFSITE_FIELD_LABELS.travelMode}
              </legend>
              <div className="flex flex-wrap gap-4">
                {TRAVEL_MODES.map((mode) => (
                  <label key={mode} className="flex items-center gap-2 text-sm" style={{ color: NAVY }}>
                    <input type="checkbox" checked={form.travelMode.includes(mode)} onChange={() => toggleTravel(mode)} />
                    {TRAVEL_MODE_LABELS[mode]}
                  </label>
                ))}
              </div>
              {errors.travelMode && <p className="mt-1 text-xs text-red-500">{errors.travelMode}</p>}
              {changed("travelMode") && <OldValue field="travelMode" value={original.travelMode} />}
            </fieldset>
            <Field label={OFFSITE_FIELD_LABELS.description} k="description" errors={errors} changed={changed("description")} old={original.description}>
              <textarea rows={3} style={fieldStyle("description")} value={form.description} onChange={(e) => set({ description: e.target.value })} />
            </Field>
            <Field label={OFFSITE_FIELD_LABELS.note} k="note" errors={errors} changed={changed("note")} old={original.note} optional>
              <textarea rows={2} style={fieldStyle("note")} value={form.note} onChange={(e) => set({ note: e.target.value })} />
            </Field>
          </section>

          {/* ── สมาชิก ─────────────────────────────── */}
          <section className="space-y-3 p-5 md:p-6" style={CARD} data-testid="amend-members">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 style={{ color: NAVY, fontWeight: 700 }}>สมาชิก</h2>
                <Pill bg="#FEF3C7" fg="#92400E">เปลี่ยนสมาชิก = ต้องลงนามใหม่</Pill>
              </div>
              <Button variant="secondary" onClick={() => setPicker((p) => !p)} disabled={full} className="min-h-[44px]" data-testid="amend-add-member">
                <Plus size={15} /> เพิ่มสมาชิก
              </Button>
            </div>

            {picker && (
              <div className="relative">
                <div className="flex items-center gap-2" style={{ ...INPUT_STYLE, padding: "8px 12px" }}>
                  <Search size={14} style={{ color: SLATE }} />
                  <input
                    autoFocus
                    className="flex-1 outline-none"
                    placeholder="ค้นหาพนักงาน (ชื่อไทย / อังกฤษ / ชื่อเล่น)"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    aria-label="ค้นหาพนักงาน"
                    data-testid="amend-search"
                  />
                </div>
                {results.length > 0 && (
                  <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl bg-white" style={{ border: "1px solid rgba(0,92,255,0.15)", boxShadow: "0 8px 24px rgba(13,27,42,0.12)" }}>
                    {results.map((e) => (
                      <li key={e._id}>
                        <button type="button" onClick={() => addMember(e)} className="touch-44 flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50" data-testid="amend-pick">
                          <UserPlus size={14} style={{ color: BLUE }} />
                          <span style={{ color: NAVY }}>{employeeDisplayName(e)}</span>
                          <span className="text-xs" style={{ color: SLATE }}>
                            {[employeeNameEn(e) !== employeeDisplayName(e) ? employeeNameEn(e) : null, e.nickName, e.position].filter(Boolean).join(" · ")}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {errors.members && <p className="text-xs text-red-500">{errors.members}</p>}

            <ul className="space-y-2">
              {rows.map((m) => {
                const isCreator = m.employee === request.createdBy;
                const tint = m.removed ? { background: "#FEF2F2", border: "1px solid #FECACA" } : m.isNew ? { background: "#F0FDF4", border: "1px solid #86EFAC" } : { background: "#FFFFFF", border: "1px solid #E2E8F0" };
                const idx = active.findIndex((a) => a.employee === m.employee);
                const dutyError = !m.removed && tried ? validation.memberErrors[idx] : "";
                return (
                  <li key={m.employee} className="flex flex-wrap items-center gap-3 rounded-xl p-3" style={tint} data-testid={m.removed ? "row-removed" : m.isNew ? "row-new" : "row-kept"}>
                    <PersonAvatar name={m.name} size={36} />
                    <div className="min-w-[150px] flex-1">
                      <div className="text-sm font-semibold" style={{ color: m.removed ? "#B91C1C" : NAVY, textDecoration: m.removed ? "line-through" : "none" }}>
                        {m.name}
                        {isCreator && <span className="ml-2 text-xs font-normal" style={{ color: BLUE }}>(ผู้สร้าง)</span>}
                      </div>
                      <div className="inline-flex items-center gap-1 text-xs" style={{ color: form.leader === m.employee && !m.removed ? "#B45309" : SLATE }}>
                        {form.leader === m.employee && !m.removed && <Crown size={12} />}
                        {form.leader === m.employee ? "หัวหน้าทีม" : "สมาชิก"}
                        {m.duty ? ` · ${m.duty}` : ""}
                      </div>
                    </div>
                    <div className="order-last w-full sm:order-none sm:w-[200px]">
                      <input
                        style={{ ...(dutyError ? INPUT_ERROR : INPUT_STYLE), padding: "7px 10px", fontSize: 13 }}
                        placeholder="หน้าที่ในงานนี้ *"
                        value={m.duty}
                        disabled={m.removed}
                        onChange={(e) => setDuty(m.employee, e.target.value)}
                        aria-label={`หน้าที่ของ ${m.name}`}
                      />
                      {dutyError && <p className="mt-1 text-xs text-red-500">{dutyError}</p>}
                    </div>
                    {m.removed ? (
                      <Pill bg="#FEE2E2" fg="#B91C1C">จะถูกลบออก</Pill>
                    ) : m.isNew ? (
                      <Pill bg="#DCFCE7" fg="#166534">เพิ่มใหม่ · รอตอบรับ</Pill>
                    ) : m.status === "accepted" ? (
                      <Pill bg="#F1F5F9" fg="#334155">ตอบรับแล้ว</Pill>
                    ) : (
                      <Pill bg="#FEF3C7" fg="#92400E">รอตอบรับ</Pill>
                    )}
                    {isCreator ? (
                      <span className="w-10" />
                    ) : m.removed ? (
                      <button type="button" onClick={() => undoRemove(m.employee)} aria-label={`ยกเลิกการลบ ${m.name}`} title="ยกเลิกการลบ" className="grid h-10 w-10 place-items-center rounded-lg border bg-white" style={{ borderColor: "#E2E8F0", color: SLATE }}>
                        <Undo2 size={16} />
                      </button>
                    ) : (
                      <button type="button" onClick={() => removeRow(m.employee)} aria-label={`นำ ${m.name} ออก`} title="นำออก" className="grid h-10 w-10 place-items-center rounded-lg border bg-white" style={{ borderColor: "#FECACA", color: "#DC2626" }} data-testid="row-remove">
                        <X size={16} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>

            <label className="block">
              <span className="mb-1 block text-sm font-medium" style={{ color: NAVY }}>
                {OFFSITE_FIELD_LABELS.leader}
              </span>
              <select style={errors.leader ? INPUT_ERROR : diff.leaderChange ? { ...INPUT_STYLE, ...AMBER } : INPUT_STYLE} value={form.leader} onChange={(e) => set({ leader: e.target.value })} data-testid="f-leader">
                <option value="">— เลือกหัวหน้าทีมจากสมาชิก —</option>
                {active.map((m) => (
                  <option key={m.employee} value={m.employee}>
                    {m.name}
                  </option>
                ))}
              </select>
              {errors.leader && <p className="mt-1 text-xs text-red-500">{errors.leader}</p>}
            </label>
          </section>
        </div>

        {/* ── ผลของการแก้ไข ──────────────────────── */}
        <aside className="space-y-4 p-5 md:p-6 lg:sticky lg:top-4" style={CARD} data-testid="amend-impact">
          <h2 style={{ color: NAVY, fontWeight: 700 }}>ผลของการแก้ไข</h2>
          {diff.changed ? (
            <>
              <div className="rounded-xl p-4 text-sm" style={{ background: "#F1F5F9" }} data-testid="amend-changes">
                <div className="mb-1 font-semibold" style={{ color: SLATE }}>
                  สิ่งที่เปลี่ยน
                </div>
                <ul className="space-y-0.5" style={{ color: NAVY }}>
                  {detailLines.map((line) => (
                    <li key={line}>• {line}</li>
                  ))}
                  {diff.membersAdded.map((n) => (
                    <li key={`a${n}`} style={{ color: "#15803D" }}>
                      + เพิ่มสมาชิก: {n}
                    </li>
                  ))}
                  {diff.membersRemoved.map((n) => (
                    <li key={`r${n}`} style={{ color: "#B91C1C" }}>
                      − นำสมาชิกออก: {n}
                    </li>
                  ))}
                </ul>
              </div>
              {resign ? (
                <div className="rounded-xl p-4 text-sm" style={{ background: "#FEF3C7", border: "1px solid #FCD34D", color: "#92400E" }} data-testid="amend-resign-box">
                  <div className="mb-1 flex items-center gap-2 font-bold">
                    <Mail size={16} /> สมาชิกเปลี่ยน — ต้องลงนามใหม่
                  </div>
                  <p>ลายเซ็นเดิมของผู้อนุมัติทั้ง 3 ขั้นจะถูกล้าง และระบบส่งอีเมลขอให้ลงนามใหม่ตามลำดับ:</p>
                  <ol className="mt-2 space-y-1.5">
                    {[
                      [leaderName, "หัวหน้าทีม"],
                      [approverName(2, "หัวหน้าแผนกบัญชี"), "บัญชี"],
                      [approverName(3, "หัวหน้าฝ่ายบุคคล"), "HR"],
                    ].map(([name, role], i) => (
                      <li key={role} className="flex items-center gap-2">
                        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white text-[11px] font-bold">{i + 1}</span>
                        {name} · {role}
                      </li>
                    ))}
                  </ol>
                  {diff.membersAdded.length > 0 && <p className="mt-2 text-xs">สมาชิกใหม่ต้องตอบรับคำเชิญก่อน แล้วจึงเริ่มขอลงนาม</p>}
                </div>
              ) : (
                <div className="rounded-xl p-4 text-sm" style={{ background: "#ECFDF5", border: "1px solid #A7F3D0", color: "#047857" }} data-testid="amend-details-box">
                  <div className="mb-1 flex items-center gap-2 font-bold">
                    <Check size={16} /> แก้เฉพาะรายละเอียด
                  </div>
                  <p>ไม่ต้องลงนามใหม่ — ลายเซ็นเดิมคงอยู่ และเอกสาร/ใบพิมพ์ปรับตามข้อมูลใหม่ทันที</p>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm" style={{ color: SLATE }} data-testid="amend-nochange">
              ยังไม่มีการเปลี่ยนแปลง
            </p>
          )}

          <label className="block">
            <span className="mb-1 block text-sm font-medium" style={{ color: NAVY }}>
              เหตุผลการแก้ไข{reasonNeeded && <span className="text-red-500"> *</span>}
            </span>
            <textarea
              rows={3}
              maxLength={AMEND_REASON_MAX}
              style={reasonError ? INPUT_ERROR : INPUT_STYLE}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-required={reasonNeeded || undefined}
              aria-invalid={!!reasonError || undefined}
              data-testid="amend-reason"
            />
            {reasonError ? <p className="mt-1 text-xs text-red-500">{reasonError}</p> : <p className="mt-1 text-xs" style={{ color: SLATE }}>บันทึกในประวัติคำขอ และแนบในอีเมลขอลงนาม</p>}
          </label>
          <ErrorBox>{error}</ErrorBox>
          <div className="hidden lg:block">{actions}</div>
        </aside>
      </div>

      {/* Phones: the actions stick to the bottom. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-white p-3 lg:hidden" style={{ borderColor: "#E2E8F0", paddingBottom: "max(12px, env(safe-area-inset-bottom))" }} data-testid="amend-actions-mobile">
        {actions}
      </div>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1B2A]/40 p-4" role="dialog" aria-modal="true" aria-label="ยืนยันการเปลี่ยนสมาชิก" data-testid="amend-confirm">
          <div className="w-full max-w-md rounded-2xl bg-white p-5">
            <p className="text-sm" style={{ color: NAVY }}>
              คำขอนี้อนุมัติแล้ว การเปลี่ยนสมาชิกจะทำให้กลับไปรออนุมัติใหม่ ยืนยันหรือไม่
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                ยกเลิก
              </Button>
              <Button onClick={() => save(true)} data-testid="amend-confirm-ok">
                ยืนยัน
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** A labelled field; amber + "เดิม: …" when its value differs from the saved one. */
function Field({ label, k, errors, changed, old, optional = false, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium" style={{ color: NAVY }}>
        {label}
        {!optional && <span className="text-red-500"> *</span>}
      </span>
      {children}
      {errors[k] && <p className="mt-1 text-xs text-red-500">{errors[k]}</p>}
      {changed && <OldValue field={k} value={old} />}
    </label>
  );
}
