"use client";

/**
 * OT ทั้งหมด (round 45, `ot_all` — HR and superadmin): everyone's OT records
 * for a date range, as a list or a per-person summary, with ส่งออก Excel for
 * payroll. The filters live in the URL search params ONLY: they are read
 * from the URL on every render and written back with router.replace —
 * never copied into state (the url-filter-state defect class). The search
 * box is an uncontrolled input; typing updates the URL after a short pause.
 *
 * Round 54: weekday and holiday OT are paid at different rates, so the list
 * is two sections ("OT วันธรรมดา", "OT วันหยุด"), each with its own total (of
 * every matching row) and its own page in the URL (?wpage= / ?hpage=). On a
 * phone the rows are stacked cards, never a sideways-scrolling table.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, Loader2, Lock, Pencil, Search, Trash2, X } from "lucide-react";
import ThaiDatePicker from "../ThaiDatePicker";
import PersonAvatar from "../PersonAvatar";
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, BLUE, FIELD_LINE, INPUT, LINE, MUTED, NAVY, PAGE, PAGE_BG, SLATE } from "../hr/hrUi";
import { thaiDateShort } from "@/lib/leave/format";
import { formatOtHours, hoursNumber, recordedAtText } from "@/lib/ot/format";
import { readOtFilters } from "@/lib/ot/rules";
import { CARD, EmptySection, ErrorNote, Modal, OtFields, RequestChip, SectionHead, StatCard, TaskList, api, entryToForm, formProblem, formToBody } from "./otUi";

const SEARCH_DELAY_MS = 350;
const TH = "px-4 py-3 text-left text-[13px] font-semibold whitespace-nowrap";
const ICON_BTN = "grid h-9 w-9 place-items-center rounded-xl border bg-white transition-colors";

function Person({ p, sub = true }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <PersonAvatar src={p.photoUrl} crop={p.photoCrop} name={p.name} size={34} />
      <div className="min-w-0">
        <p className="truncate text-[14px] font-semibold" style={{ color: NAVY }}>
          {p.name}
        </p>
        {sub && (
          <p className="truncate text-[12px]" style={{ color: SLATE }}>
            {p.deptName}
          </p>
        )}
      </div>
    </div>
  );
}

export default function OtAll() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const f = useMemo(() => readOtFilters(new URLSearchParams(qs)), [qs]);

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [edit, setEdit] = useState(null); // { entry, form }
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const searchRef = useRef(null);
  const searchTimer = useRef(null);

  /** Write filter changes to the URL (empty → removed); any filter change sends both sections back to page 1. */
  const setParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(qs);
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "") next.delete(k);
        else next.set(k, String(v));
      }
      if (!("wpage" in patch) && !("hpage" in patch)) {
        next.delete("wpage");
        next.delete("hpage");
      }
      const s = next.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [qs, pathname, router]
  );

  useEffect(() => {
    let alive = true;
    setError("");
    api(`/api/ot/all?${qs}`)
      .then((j) => alive && setData(j))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [qs, reloadKey]);

  // The search box follows the URL (back / forward, ล้างตัวกรอง) unless the user is typing in it.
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

  const saveEdit = async (e) => {
    e.preventDefault();
    const problem = formProblem(edit.form);
    setEditError(problem);
    if (problem) return;
    setSaving(true);
    try {
      await api(`/api/ot/${edit.entry._id}`, { method: "PATCH", body: formToBody(edit.form) });
      setEdit(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setEditError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await api(`/api/ot/${confirm._id}`, { method: "DELETE" });
      setConfirm(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err.message);
      setConfirm(null);
    } finally {
      setDeleting(false);
    }
  };

  const s = data?.stats;
  const loading = !data && !error;
  const stale = data && readOtFilters(data.filters).view !== f.view; // view switched, new data on its way
  const exportHref = `/api/ot/export?${new URLSearchParams({ ...(f.q && { q: f.q }), ...(f.dept && { dept: f.dept }), ...(f.emp && { emp: f.emp }), from: f.from, to: f.to })}`;

  return (
    <div className={PAGE} style={PAGE_BG}>
      <div className="mx-auto max-w-[1200px] space-y-4" data-testid="ot-all">
        <p className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[13px]" style={{ background: "#EFF5FF", borderColor: "#C9DBFF", color: "#0047C7" }}>
          <Lock size={15} />
          เห็นเฉพาะ HR และ superadmin — พนักงานทั่วไปเห็นแค่ “OT ของฉัน”
        </p>

        {/* Filters */}
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative w-full sm:w-[300px]">
            <label htmlFor="ot-q" className="sr-only">
              ค้นหาชื่อพนักงาน
            </label>
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: MUTED }} />
            <input id="ot-q" ref={searchRef} type="search" defaultValue={f.q} onChange={onSearch} placeholder="ค้นหาชื่อพนักงาน" className={`${INPUT} pl-10`} data-testid="ot-search" />
          </div>
          <label className="block w-full text-[13px] font-semibold sm:w-[180px]" style={{ color: NAVY }}>
            แผนก
            <select value={f.dept} onChange={(e) => setParams({ dept: e.target.value })} className={`${INPUT} mt-1.5 font-normal`} data-testid="ot-dept">
              <option value="">ทุกแผนก</option>
              {(data?.departments || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              <option value="none">ไม่ระบุแผนก</option>
            </select>
          </label>
          <div className="w-[calc(50%-6px)] sm:w-[160px]">
            <label htmlFor="ot-from" className="mb-1.5 block text-[13px] font-semibold" style={{ color: NAVY }}>
              ตั้งแต่วันที่
            </label>
            <ThaiDatePicker id="ot-from" value={f.from} onChange={(from) => setParams({ from })} testid="ot-from" />
          </div>
          <div className="w-[calc(50%-6px)] sm:w-[160px]">
            <label htmlFor="ot-to" className="mb-1.5 block text-[13px] font-semibold" style={{ color: NAVY }}>
              ถึงวันที่
            </label>
            <ThaiDatePicker id="ot-to" value={f.to} onChange={(to) => setParams({ to })} min={f.from} testid="ot-to" />
          </div>
          <a href={exportHref} className={`${BTN_SECONDARY} w-full sm:ml-auto sm:w-auto`} data-testid="ot-export" download>
            <Download size={17} />
            ส่งออก Excel
          </a>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="ot-all-stats">
          <StatCard label="OT วันธรรมดา" value={s ? formatOtHours(s.weekday.hours) : "–"} sub={s ? `${s.weekday.count} รายการ` : ""} testid="stat-weekday" />
          <StatCard label="OT วันหยุด" value={s ? formatOtHours(s.holiday.hours) : "–"} sub={s ? `${s.holiday.count} รายการ` : ""} testid="stat-holiday" />
          <StatCard label="วันหยุดที่ไม่มีคำขอ" value={s ? `${s.holidayNoRequest} รายการ` : "–"} sub="OT วันหยุดที่ไม่มีคำขอ OT ที่อนุมัติ" testid="stat-no-request" />
          <StatCard label="พนักงานที่มี OT" value={s ? `${s.people} คน` : "–"} sub={s ? `รวม ${formatOtHours(s.totalHours)}` : ""} testid="stat-people" />
        </div>

        {/* View toggle + focus chip */}
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="มุมมอง" className="inline-flex rounded-xl p-1" style={{ background: "#E9EEF6" }}>
            {[
              ["list", "รายการ"],
              ["summary", "สรุปรายคน"],
            ].map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={f.view === v}
                onClick={() => setParams({ view: v === "list" ? "" : v })}
                className="min-h-[40px] rounded-lg px-4 text-[14px] font-semibold"
                style={f.view === v ? { background: "#fff", color: NAVY, boxShadow: "0 1px 2px rgba(13,27,42,.08)" } : { color: SLATE }}
                data-testid={`ot-view-${v}`}
              >
                {label}
              </button>
            ))}
          </div>
          {f.emp && (
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-white py-1 pl-3 pr-1 text-[13px]" style={{ borderColor: FIELD_LINE, color: NAVY }} data-testid="ot-focus">
              เฉพาะ: {data?.focus?.name || "พนักงานที่เลือก"}
              <button type="button" onClick={() => setParams({ emp: "" })} aria-label="แสดงทุกคน" className="grid h-7 w-7 place-items-center rounded-full hover:bg-[#F5F8FF]">
                <X size={14} />
              </button>
            </span>
          )}
        </div>

        <ErrorNote>{error}</ErrorNote>

        {loading || stale ? (
          <div className="flex justify-center py-14" style={CARD}>
            <Loader2 size={22} className="animate-spin" style={{ color: BLUE }} />
          </div>
        ) : !data ? null : f.view === "summary" ? (
          <div style={{ ...CARD, overflow: "hidden" }}>
            <SummaryTable people={data.people || []} onPick={(id) => setParams({ view: "", emp: id })} />
          </div>
        ) : (
          [
            ["weekday", "OT วันธรรมดา", "wpage"],
            ["holiday", "OT วันหยุด", "hpage"],
          ].map(([type, label, pageKey]) => (
            <OtSection
              key={type}
              type={type}
              label={label}
              sec={data[type]}
              onPage={(n) => setParams({ [pageKey]: n > 1 ? n : "" })}
              onEdit={(r) => {
                setEditError("");
                setEdit({ entry: r, form: entryToForm(r) });
              }}
              onDelete={setConfirm}
            />
          ))
        )}

        <p className="text-[12px]" style={{ color: MUTED }}>
          วันหยุด = วันหยุดประจำสัปดาห์หรือวันหยุดบริษัท (คิดจากวันที่ทำ) · “สรุปรายคน” = จำนวนครั้งและชั่วโมงแยกวันธรรมดา / วันหยุด ในช่วงวันที่ที่เลือก (คลิกชื่อเพื่อดูรายการ) · ส่งออก Excel ตามตัวกรองปัจจุบัน
        </p>
      </div>

      {edit && (
        <Modal title={`แก้ไข OT — ${edit.entry.employee.name}`} onClose={() => !saving && setEdit(null)} testid="ot-edit-dialog">
          <form onSubmit={saveEdit} noValidate>
            <OtFields value={edit.form} onChange={(form) => setEdit((x) => ({ ...x, form }))} idPrefix="ot-edit" />
            <div className="mt-4 space-y-3">
              <ErrorNote>{editError}</ErrorNote>
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setEdit(null)} disabled={saving} className={BTN_SECONDARY}>
                  ยกเลิก
                </button>
                <button type="submit" disabled={saving} className={BTN_PRIMARY} data-testid="ot-edit-save">
                  {saving && <Loader2 size={16} className="animate-spin" />}
                  บันทึกการแก้ไข
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {confirm && (
        <Modal title="ลบรายการ OT" onClose={() => !deleting && setConfirm(null)} testid="ot-all-confirm">
          <p className="text-[14px]" style={{ color: NAVY }}>
            ลบ OT ของ {confirm.employee.name} วันที่ {thaiDateShort(confirm.date)} ({formatOtHours(confirm.hours)}) ใช่หรือไม่? ลบแล้วกู้คืนไม่ได้
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" onClick={() => setConfirm(null)} disabled={deleting} className={BTN_SECONDARY}>
              ยกเลิก
            </button>
            <button type="button" onClick={remove} disabled={deleting} className={BTN_DANGER}>
              {deleting && <Loader2 size={16} className="animate-spin" />}
              ลบรายการ
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Date cell text: the date, and on a holiday its reason underneath. */
function DateCell({ r }) {
  return (
    <>
      <span className="whitespace-nowrap">{thaiDateShort(r.date)}</span>
      {r.dayType === "holiday" && r.dayReason ? (
        <span className="block text-[12px]" style={{ color: "#15803D" }} data-testid="ot-day-reason">
          {r.dayReason}
        </span>
      ) : null}
    </>
  );
}

function RowButtons({ r, onEdit, onDelete }) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" aria-label="แก้ไข" title="แก้ไข" onClick={() => onEdit(r)} className={`${ICON_BTN} hover:bg-[#F5F8FF]`} style={{ borderColor: LINE, color: NAVY }} data-testid="ot-all-edit">
        <Pencil size={15} />
      </button>
      <button type="button" aria-label="ลบ" title="ลบ" onClick={() => onDelete(r)} className={`${ICON_BTN} hover:bg-[#FEF2F2]`} style={{ borderColor: "#FECACA", color: "#DC2626" }} data-testid="ot-all-delete">
        <Trash2 size={15} />
      </button>
    </div>
  );
}

/** One day-type section: heading + total, a table (md+) or cards (phone), and its own pager. */
function OtSection({ type, label, sec, onPage, onEdit, onDelete }) {
  const holiday = type === "holiday";
  const rows = sec?.rows || [];
  return (
    <section style={{ ...CARD, overflow: "hidden" }} data-testid={`ot-section-${type}`}>
      <SectionHead type={type} label={label} total={sec?.total || { hours: 0, count: 0 }} testid={`ot-section-${type}-head`} />
      {rows.length === 0 ? (
        <EmptySection />
      ) : (
        <>
          <table className="hidden w-full border-collapse md:table" data-testid="ot-all-table">
            <thead>
              <tr style={{ background: "#F8FAFD", color: SLATE }}>
                <th className={TH}>พนักงาน</th>
                <th className={TH}>วันที่ทำ</th>
                <th className={TH} style={{ textAlign: "center" }}>
                  จำนวน
                </th>
                <th className={TH}>งานที่ทำ</th>
                {holiday && <th className={TH}>คำขอ OT</th>}
                <th className={`${TH} hidden lg:table-cell`}>บันทึกเมื่อ</th>
                <th className={TH} style={{ width: 96 }}>
                  <span className="sr-only">จัดการ</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r._id} style={{ borderTop: `1px solid ${LINE}` }} data-testid="ot-all-row">
                  <td className="max-w-[220px] px-4 py-3.5 align-top">
                    <Person p={r.employee} />
                  </td>
                  <td className="px-4 py-3.5 align-top text-[14px]" style={{ color: NAVY }}>
                    <DateCell r={r} />
                  </td>
                  <td className="px-4 py-3.5 text-center align-top text-[14px] font-semibold" style={{ color: NAVY }}>
                    {hoursNumber(r.hours)}
                  </td>
                  <td className="min-w-0 px-4 py-3.5 align-top">
                    <TaskList entry={r} testid="ot-all-tasks" />
                  </td>
                  {holiday && (
                    <td className="px-4 py-3.5 align-top">
                      <RequestChip has={r.hasApprovedRequest} />
                    </td>
                  )}
                  <td className="hidden whitespace-nowrap px-4 py-3.5 align-top text-[13px] lg:table-cell" style={{ color: MUTED }}>
                    {recordedAtText(r.createdAt)}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <RowButtons r={r} onEdit={onEdit} onDelete={onDelete} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="md:hidden" data-testid="ot-all-cards">
            {rows.map((r) => (
              <li key={r._id} className="space-y-2.5 px-4 py-3.5" style={{ borderTop: `1px solid ${LINE}` }} data-testid="ot-all-card">
                <div className="flex items-start justify-between gap-3">
                  <Person p={r.employee} />
                  <RowButtons r={r} onEdit={onEdit} onDelete={onDelete} />
                </div>
                <div className="flex flex-wrap items-start justify-between gap-2 text-[14px]" style={{ color: NAVY }}>
                  <div>
                    <DateCell r={r} />
                  </div>
                  <div className="flex items-center gap-2">
                    {holiday && <RequestChip has={r.hasApprovedRequest} />}
                    <b>{formatOtHours(r.hours)}</b>
                  </div>
                </div>
                <TaskList entry={r} testid="ot-all-tasks" />
                <p className="text-[12px]" style={{ color: MUTED }}>
                  บันทึกเมื่อ {recordedAtText(r.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
      {sec?.pages > 1 && (
        <div className="flex items-center justify-end gap-2 px-4 py-3 text-[13px]" style={{ color: SLATE, borderTop: `1px solid ${LINE}` }} data-testid={`ot-pager-${type}`}>
          <span>
            หน้า {sec.page} / {sec.pages}
          </span>
          <button type="button" disabled={sec.page <= 1} onClick={() => onPage(sec.page - 1)} aria-label="หน้าก่อน" className={`${BTN_SECONDARY} !min-h-[40px] !px-3`}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" disabled={sec.page >= sec.pages} onClick={() => onPage(sec.page + 1)} aria-label="หน้าถัดไป" className={`${BTN_SECONDARY} !min-h-[40px] !px-3`}>
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </section>
  );
}

function SummaryTable({ people, onPick }) {
  if (!people.length) {
    return (
      <p className="py-14 text-center text-[14px]" style={{ color: SLATE }} data-testid="ot-all-empty">
        ไม่มี OT ในช่วงนี้
      </p>
    );
  }
  const sum = (k) => people.reduce((s, p) => s + p[k], 0);
  const NUM = "px-4 py-3 text-right text-[14px]";
  return (
    <>
      <table className="hidden w-full border-collapse md:table" data-testid="ot-summary-table">
        <thead>
          <tr style={{ background: "#F8FAFD", color: SLATE }}>
            <th className={TH}>พนักงาน</th>
            <th className={TH}>แผนก</th>
            <th className={TH} style={{ textAlign: "center" }}>
              จำนวนครั้ง
            </th>
            <th className={TH} style={{ textAlign: "right" }}>
              วันธรรมดา (ชม.)
            </th>
            <th className={TH} style={{ textAlign: "right" }}>
              วันหยุด (ชม.)
            </th>
            <th className={TH} style={{ textAlign: "right" }}>
              รวม (ชม.)
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id} style={{ borderTop: `1px solid ${LINE}` }} data-testid="ot-summary-row">
              <td className="px-4 py-3">
                <button type="button" onClick={() => onPick(p.id)} className="text-left hover:underline" title="ดูรายการของคนนี้" data-testid="ot-summary-name">
                  <Person p={p} sub={false} />
                </button>
              </td>
              <td className="px-4 py-3 text-[14px]" style={{ color: SLATE }}>
                {p.deptName}
              </td>
              <td className="px-4 py-3 text-center text-[14px]" style={{ color: NAVY }}>
                {p.count}
              </td>
              <td className={NUM} style={{ color: NAVY }} data-testid="ot-summary-weekday">
                {hoursNumber(p.weekdayHours)}
              </td>
              <td className={NUM} style={{ color: NAVY }} data-testid="ot-summary-holiday">
                {hoursNumber(p.holidayHours)}
              </td>
              <td className={`${NUM} font-semibold`} style={{ color: NAVY }}>
                {hoursNumber(p.hours)}
              </td>
            </tr>
          ))}
          <tr style={{ borderTop: `2px solid ${LINE}`, background: "#F8FAFD" }} data-testid="ot-summary-total">
            <td className="px-4 py-3 text-[14px] font-bold" style={{ color: NAVY }} colSpan={2}>
              รวม
            </td>
            <td className="px-4 py-3 text-center text-[14px] font-bold" style={{ color: NAVY }}>
              {sum("count")}
            </td>
            <td className={`${NUM} font-bold`} style={{ color: NAVY }}>
              {hoursNumber(sum("weekdayHours"))}
            </td>
            <td className={`${NUM} font-bold`} style={{ color: NAVY }}>
              {hoursNumber(sum("holidayHours"))}
            </td>
            <td className={`${NUM} font-bold`} style={{ color: NAVY }}>
              {hoursNumber(sum("hours"))}
            </td>
          </tr>
        </tbody>
      </table>
      <ul className="md:hidden" data-testid="ot-summary-cards">
        {[...people, null].map((p) =>
          p ? (
            <li key={p.id} className="space-y-2 px-4 py-3.5" style={{ borderTop: `1px solid ${LINE}` }} data-testid="ot-summary-card">
              <button type="button" onClick={() => onPick(p.id)} className="text-left" title="ดูรายการของคนนี้">
                <Person p={p} />
              </button>
              <SummaryNums count={p.count} weekday={p.weekdayHours} holiday={p.holidayHours} total={p.hours} />
            </li>
          ) : (
            <li key="total" className="space-y-2 px-4 py-3.5" style={{ borderTop: `2px solid ${LINE}`, background: "#F8FAFD" }}>
              <p className="text-[14px] font-bold" style={{ color: NAVY }}>
                รวม
              </p>
              <SummaryNums count={sum("count")} weekday={sum("weekdayHours")} holiday={sum("holidayHours")} total={sum("hours")} />
            </li>
          )
        )}
      </ul>
    </>
  );
}

function SummaryNums({ count, weekday, holiday, total }) {
  return (
    <dl className="grid grid-cols-4 gap-2 text-[12px]" style={{ color: SLATE }}>
      {[
        ["ครั้ง", count],
        ["ธรรมดา", hoursNumber(weekday)],
        ["วันหยุด", hoursNumber(holiday)],
        ["รวม ชม.", hoursNumber(total)],
      ].map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className="text-[14px] font-semibold" style={{ color: NAVY }}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}
