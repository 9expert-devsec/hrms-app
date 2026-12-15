"use client";

/**
 * OT ของฉัน (round 45): the caller's own OT records for a month, three
 * stats, and the "บันทึก OT" card (which becomes "แก้ไข OT" when an entry is
 * loaded into it). Saved = done: no approval, HR sees it at once.
 * Desktop: two columns (list | 360-px form). Phones: form, stats, cards.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, BLUE, LINE, MUTED, NAVY, PAGE, PAGE_BG, SLATE } from "../hr/hrUi";
import { thaiDateShort } from "@/lib/leave/format";
import { formatOtHours, yearRangeText } from "@/lib/ot/format";
import { currentMonth } from "@/lib/ot/rules";
import { CARD, ErrorNote, Modal, MonthPicker, OtFields, StatCard, TaskList, api, emptyEntry, entryToForm, formProblem, formToBody } from "./otUi";

const ICON_BTN = "grid h-11 w-11 place-items-center rounded-xl border bg-white transition-colors md:h-9 md:w-9";

function RowActions({ entry, onEdit, onDelete }) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" onClick={() => onEdit(entry)} aria-label="แก้ไข" title="แก้ไข" className={`${ICON_BTN} hover:bg-[#F5F8FF]`} style={{ borderColor: LINE, color: NAVY }} data-testid="ot-edit">
        <Pencil size={15} />
      </button>
      <button type="button" onClick={() => onDelete(entry)} aria-label="ลบ" title="ลบ" className={`${ICON_BTN} hover:bg-[#FEF2F2]`} style={{ borderColor: "#FECACA", color: "#DC2626" }} data-testid="ot-delete">
        <Trash2 size={15} />
      </button>
    </div>
  );
}

export default function MyOt() {
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(emptyEntry);
  const [formKey, setFormKey] = useState(0); // a new key = a fresh editor (no leftover empty list or undo history)
  const [editing, setEditing] = useState(null); // entry id being edited
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState(null); // entry to delete
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async (m) => {
    setLoadError("");
    try {
      setData(await api(`/api/ot?month=${m}`));
    } catch (e) {
      setLoadError(e.message);
    }
  }, []);

  useEffect(() => {
    setData(null);
    load(month);
  }, [month, load]);

  const reset = () => {
    setForm(emptyEntry());
    setFormKey((k) => k + 1);
    setEditing(null);
    setFormError("");
  };

  const save = async (e) => {
    e.preventDefault();
    setNotice("");
    const problem = formProblem(form);
    setFormError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const body = formToBody(form);
      if (editing) await api(`/api/ot/${editing}`, { method: "PATCH", body });
      else await api("/api/ot", { method: "POST", body });
      setNotice(editing ? "บันทึกการแก้ไขแล้ว" : "บันทึก OT แล้ว");
      const savedMonth = form.date.slice(0, 7);
      reset();
      if (savedMonth !== month) setMonth(savedMonth);
      else await load(month);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (entry) => {
    setEditing(entry._id);
    setForm(entryToForm(entry));
    setFormError("");
    setNotice("");
    if (typeof window !== "undefined" && window.innerWidth < 1024) document.getElementById("ot-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await api(`/api/ot/${confirm._id}`, { method: "DELETE" });
      if (editing === confirm._id) reset();
      setConfirm(null);
      setNotice("ลบรายการแล้ว");
      await load(month);
    } catch (err) {
      setLoadError(err.message);
      setConfirm(null);
    } finally {
      setDeleting(false);
    }
  };

  const s = data?.stats;
  const entries = data?.entries || [];

  return (
    <div className={PAGE} style={PAGE_BG}>
      <div className="mx-auto max-w-[1200px]" data-testid="my-ot">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <MonthPicker value={month} onChange={setMonth} />
          <p className="text-[13px]" style={{ color: MUTED }}>
            เห็นเฉพาะ OT ของคุณเอง
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
          {/* Form card: first on phones, right column on desktop. */}
          <form id="ot-form" onSubmit={save} className="order-1 p-5 lg:order-2 lg:sticky lg:top-4" style={CARD} data-testid="ot-form" noValidate>
            <h2 className="mb-4 text-[18px] font-bold" style={{ color: NAVY }}>
              {editing ? "แก้ไข OT" : "บันทึก OT"}
            </h2>
            <OtFields key={formKey} value={form} onChange={setForm} idPrefix="ot" />
            <div className="mt-4 space-y-3">
              <ErrorNote>{formError}</ErrorNote>
              {notice && (
                <p role="status" className="rounded-xl px-3 py-2 text-[13px]" style={{ background: "#ECFDF5", color: "#047857" }} data-testid="ot-notice">
                  {notice}
                </p>
              )}
              <div className="flex items-center justify-end gap-3">
                {editing && (
                  <button type="button" onClick={reset} className="mr-auto min-h-[44px] px-1 text-[14px] font-medium underline-offset-2 hover:underline" style={{ color: SLATE }} data-testid="ot-cancel-edit">
                    ยกเลิก
                  </button>
                )}
                <button type="button" onClick={reset} className={BTN_SECONDARY} data-testid="ot-clear">
                  ล้าง
                </button>
                <button type="submit" disabled={saving} className={BTN_PRIMARY} data-testid="ot-submit">
                  {saving ? <Loader2 size={16} className="animate-spin" /> : editing ? null : <Plus size={16} />}
                  {editing ? "บันทึกการแก้ไข" : "บันทึก OT"}
                </button>
              </div>
            </div>
          </form>

          <div className="order-2 min-w-0 space-y-4 lg:order-1">
            <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 md:pb-0" data-testid="ot-stats">
              <div className="w-[70%] shrink-0 snap-start md:w-auto">
                <StatCard label="OT เดือนนี้" value={s ? formatOtHours(s.monthHours) : "–"} sub={s ? `${s.monthCount} รายการ` : ""} testid="stat-month" />
              </div>
              <div className="w-[70%] shrink-0 snap-start md:w-auto">
                <StatCard label="OT ปีนี้" value={s ? formatOtHours(s.yearHours) : "–"} sub={s ? yearRangeText(s.year) : ""} testid="stat-year" />
              </div>
              <div className="w-[70%] shrink-0 snap-start md:w-auto">
                <StatCard label="ล่าสุด" value={s?.latest ? thaiDateShort(s.latest.date, { weekday: false }) : "–"} sub={s?.latest ? formatOtHours(s.latest.hours) : "ยังไม่มีรายการ"} testid="stat-latest" />
              </div>
            </div>

            <ErrorNote>{loadError}</ErrorNote>

            <div style={{ ...CARD, overflow: "hidden" }} data-testid="ot-table">
              {!data && !loadError ? (
                <div className="flex justify-center py-14">
                  <Loader2 size={22} className="animate-spin" style={{ color: BLUE }} />
                </div>
              ) : entries.length === 0 ? (
                <p className="py-14 text-center text-[14px]" style={{ color: SLATE }} data-testid="ot-empty">
                  ยังไม่มี OT ในเดือนนี้
                </p>
              ) : (
                <>
                  {/* Desktop table */}
                  <table className="hidden w-full border-collapse md:table">
                    <thead>
                      <tr style={{ background: "#F8FAFD" }}>
                        <th className="px-4 py-3 text-left text-[13px] font-semibold" style={{ color: SLATE, width: 150 }}>
                          วันที่ทำ
                        </th>
                        <th className="px-4 py-3 text-left text-[13px] font-semibold" style={{ color: SLATE, width: 90 }}>
                          จำนวน
                        </th>
                        <th className="px-4 py-3 text-left text-[13px] font-semibold" style={{ color: SLATE }}>
                          งานที่ทำ
                        </th>
                        <th className="px-4 py-3" style={{ width: 110 }}>
                          <span className="sr-only">จัดการ</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {entries.map((e) => (
                        <tr key={e._id} style={{ borderTop: `1px solid ${LINE}`, background: editing === e._id ? "#F5F8FF" : undefined }} data-testid="ot-row">
                          <td className="px-4 py-3.5 align-top text-[14px]" style={{ color: NAVY }}>
                            {thaiDateShort(e.date)}
                          </td>
                          <td className="px-4 py-3.5 align-top text-[14px] font-semibold" style={{ color: NAVY }}>
                            {formatOtHours(e.hours)}
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <TaskList entry={e} testid="ot-row-tasks" />
                          </td>
                          <td className="px-4 py-3 align-top">
                            <RowActions entry={e} onEdit={startEdit} onDelete={setConfirm} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {/* Phone cards */}
                  <ul className="md:hidden">
                    {entries.map((e, i) => (
                      <li key={e._id} className="p-4" style={{ borderTop: i ? `1px solid ${LINE}` : undefined, background: editing === e._id ? "#F5F8FF" : undefined }} data-testid="ot-card">
                        <div className="mb-2 flex items-start justify-between gap-3">
                          <div>
                            <p className="text-[14px] font-semibold" style={{ color: NAVY }}>
                              {thaiDateShort(e.date)}
                            </p>
                            <p className="text-[13px]" style={{ color: SLATE }}>
                              {formatOtHours(e.hours)}
                            </p>
                          </div>
                          <RowActions entry={e} onEdit={startEdit} onDelete={setConfirm} />
                        </div>
                        <TaskList entry={e} testid="ot-card-tasks" />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <p className="text-[12px]" style={{ color: MUTED }}>
              แก้ไข/ลบได้เฉพาะรายการของตัวเอง · ข้อมูลส่งถึงฝ่ายบุคคลทันทีที่บันทึก
            </p>
          </div>
        </div>
      </div>

      {confirm && (
        <Modal title="ลบรายการ OT" onClose={() => !deleting && setConfirm(null)} testid="ot-confirm">
          <p className="text-[14px]" style={{ color: NAVY }}>
            ลบ OT วันที่ {thaiDateShort(confirm.date)} ({formatOtHours(confirm.hours)}) ใช่หรือไม่? ลบแล้วกู้คืนไม่ได้
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" onClick={() => setConfirm(null)} disabled={deleting} className={BTN_SECONDARY}>
              ยกเลิก
            </button>
            <button type="button" onClick={remove} disabled={deleting} className={BTN_DANGER} data-testid="ot-confirm-delete">
              {deleting && <Loader2 size={16} className="animate-spin" />}
              ลบรายการ
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
