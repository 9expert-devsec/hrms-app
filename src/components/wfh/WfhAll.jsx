"use client";

/**
 * Work from home ทั้งหมด (round 48, `wfh_all` — HR and superadmin):
 * everyone's WFH requests overlapping a date range, with ส่งออก Excel. The
 * filters live in the URL search params ONLY: read from the URL on every
 * render, written back with router.replace — never copied into state. The
 * search box is an uncontrolled input that writes `q` after a short pause.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, FileText, Loader2, Lock, Search } from "lucide-react";
import ThaiDatePicker from "../ThaiDatePicker";
import PersonAvatar from "../PersonAvatar";
import { BLUE, BTN_SECONDARY, INPUT, LINE, MUTED, NAVY, PAGE, PAGE_BG, SLATE } from "../hr/hrUi";
import { STATUS_CHIPS } from "@/lib/leave/flow";
import { formatLeaveAmount, thaiDateRange, thaiDateShort } from "@/lib/leave/format";
import { WFH_REASON_SHORT, WFH_STATUS_FILTERS, readWfhFilters } from "@/lib/wfh/rules";

const SEARCH_DELAY_MS = 350;
const CARD = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 16 };
const TH = "px-4 py-3 text-left text-[13px] font-semibold whitespace-nowrap";

function Stat({ label, value, sub, testid }) {
  return (
    <div className="min-w-0 p-4 md:p-5" style={CARD} data-testid={testid}>
      <p className="text-[13px]" style={{ color: SLATE }}>{label}</p>
      <p className="mt-1 truncate text-[26px] font-bold leading-tight" style={{ color: NAVY }}>{value}</p>
      {sub ? <p className="mt-1 text-[12px]" style={{ color: MUTED }}>{sub}</p> : null}
    </div>
  );
}

/** "17–18 ธ.ค. · 2 วัน", or the half-day / time text. */
function amountText(r, hoursPerDay) {
  const range = thaiDateRange(r.startDate, r.endDate).replace(/ \d{4}$/, "");
  if (r.unit === "half_day") return `${range} · ครึ่งวัน${r.halfDayPeriod === "afternoon" ? "บ่าย" : "เช้า"}`;
  if (r.unit === "hourly") return `${range} · ${r.startTime}–${r.endTime}`;
  return `${range} · ${formatLeaveAmount(r.totalHours, { unit: r.unit, hoursPerDay })}`;
}

export default function WfhAll() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const f = useMemo(() => readWfhFilters(new URLSearchParams(qs)), [qs]);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const searchRef = useRef(null);
  const searchTimer = useRef(null);

  const setParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(qs);
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "" || (k === "status" && v === "all")) next.delete(k);
        else next.set(k, String(v));
      }
      if (!("page" in patch)) next.delete("page");
      const s = next.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [qs, pathname, router]
  );

  useEffect(() => {
    let alive = true;
    setError("");
    fetch(`/api/wfh/all?${qs}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => alive && (j.ok ? setData(j) : setError(j.message || j.error || "โหลดไม่สำเร็จ")))
      .catch(() => alive && setError("โหลดไม่สำเร็จ"));
    return () => {
      alive = false;
    };
  }, [qs]);

  // The search box follows the URL unless the user is typing in it.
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

  const s = data?.stats;
  const exportHref = `/api/wfh/export?${new URLSearchParams({ ...(f.q && { q: f.q }), ...(f.dept && { dept: f.dept }), ...(f.status !== "all" && { status: f.status }), from: f.from, to: f.to })}`;

  return (
    <div className={PAGE} style={PAGE_BG}>
      <div className="mx-auto max-w-[1200px] space-y-4" data-testid="wfh-all">
        <p className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[13px]" style={{ background: "#EFF5FF", borderColor: "#C9DBFF", color: "#0047C7" }}>
          <Lock size={15} /> เห็นเฉพาะ HR และ superadmin
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <div className="relative w-full sm:w-[260px]">
            <label htmlFor="wfh-q" className="sr-only">ค้นหาชื่อพนักงาน</label>
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: MUTED }} />
            <input id="wfh-q" ref={searchRef} type="search" defaultValue={f.q} onChange={onSearch} placeholder="ค้นหาชื่อพนักงาน" className={`${INPUT} pl-10`} data-testid="wfh-all-search" />
          </div>
          <label className="block w-full text-[13px] font-semibold sm:w-[170px]" style={{ color: NAVY }}>
            แผนก
            <select value={f.dept} onChange={(e) => setParams({ dept: e.target.value })} className={`${INPUT} mt-1.5 font-normal`} data-testid="wfh-all-dept">
              <option value="">ทุกแผนก</option>
              {(data?.departments || []).map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
              <option value="none">ไม่ระบุแผนก</option>
            </select>
          </label>
          <div className="w-[calc(50%-6px)] sm:w-[150px]">
            <label htmlFor="wfh-from" className="mb-1.5 block text-[13px] font-semibold" style={{ color: NAVY }}>ตั้งแต่วันที่</label>
            <ThaiDatePicker id="wfh-from" value={f.from} onChange={(from) => setParams({ from })} testid="wfh-all-from" />
          </div>
          <div className="w-[calc(50%-6px)] sm:w-[150px]">
            <label htmlFor="wfh-to" className="mb-1.5 block text-[13px] font-semibold" style={{ color: NAVY }}>ถึงวันที่</label>
            <ThaiDatePicker id="wfh-to" value={f.to} min={f.from} onChange={(to) => setParams({ to })} testid="wfh-all-to" />
          </div>
          <label className="block w-full text-[13px] font-semibold sm:w-[150px]" style={{ color: NAVY }}>
            สถานะ
            <select value={f.status} onChange={(e) => setParams({ status: e.target.value })} className={`${INPUT} mt-1.5 font-normal`} data-testid="wfh-all-status">
              {Object.entries(WFH_STATUS_FILTERS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </label>
          <a href={exportHref} className={`${BTN_SECONDARY} w-full sm:ml-auto sm:w-auto`} data-testid="wfh-all-export" download>
            <Download size={17} /> ส่งออก Excel
          </a>
        </div>

        <div className="grid gap-3 sm:grid-cols-3" data-testid="wfh-all-stats">
          <Stat label="WFH วันนี้" value={s ? `${s.todayPeople} คน` : "–"} sub={s ? thaiDateShort(s.today) : ""} testid="stat-today" />
          <Stat label="ช่วงที่เลือก" value={s ? `${s.count} คำขอ` : "–"} sub={s ? `${s.people} คน` : ""} testid="stat-range" />
          <Stat label="รออนุมัติ" value={s ? `${s.pending} คำขอ` : "–"} testid="stat-pending" />
        </div>

        {error && <p role="alert" className="rounded-xl px-3 py-2 text-[13px]" style={{ background: "#FEF2F2", color: "#B91C1C" }}>{error}</p>}

        <div style={{ ...CARD, overflow: "hidden" }}>
          {!data && !error ? (
            <div className="flex justify-center py-14"><Loader2 size={22} className="animate-spin" style={{ color: BLUE }} /></div>
          ) : !data ? null : data.rows.length === 0 ? (
            <p className="py-14 text-center text-[14px]" style={{ color: SLATE }} data-testid="wfh-all-empty">ไม่มีคำขอ Work from home ในช่วงนี้</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse" data-testid="wfh-all-table">
                <thead>
                  <tr style={{ background: "#F8FAFD", color: SLATE }}>
                    <th className={TH}>พนักงาน</th>
                    <th className={TH}>วันที่</th>
                    <th className={TH}>สถานะ · จำนวน</th>
                    <th className={TH}>สาเหตุ</th>
                    <th className={TH}><span className="sr-only">แบบฟอร์ม</span></th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => {
                    const c = STATUS_CHIPS[r.status] || { label: r.status, bg: "#EEF2F7", color: "#475569" };
                    return (
                      <tr key={r._id} style={{ borderTop: `1px solid ${LINE}` }} data-testid="wfh-all-row">
                        <td className="max-w-[240px] px-4 py-3.5 align-top">
                          <div className="flex min-w-0 items-center gap-3">
                            <PersonAvatar src={r.employee.photoUrl} crop={r.employee.photoCrop} name={r.employee.name} size={34} />
                            <div className="min-w-0">
                              <p className="truncate text-[14px] font-semibold" style={{ color: NAVY }}>{r.employee.name}</p>
                              <p className="truncate text-[12px]" style={{ color: SLATE }}>{r.employee.deptName}</p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 align-top text-[14px]" style={{ color: NAVY }}>{thaiDateShort(r.startDate)}</td>
                        <td className="px-4 py-3.5 align-top text-[13px]" style={{ color: NAVY }}>
                          <span className="mr-2 inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: c.bg, color: c.color }}>{c.label}</span>
                          {amountText(r, data.hoursPerDay)}
                        </td>
                        <td className="px-4 py-3.5 align-top text-[14px]" style={{ color: NAVY }}>
                          <span className="font-semibold">{WFH_REASON_SHORT[r.reasonType] || "-"}</span>
                          {r.reasonDetail && <span style={{ color: SLATE }}> · {r.reasonDetail}</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 align-top">
                          <Link href={`/dashboard/wfh/${r._id}`} className="inline-flex items-center gap-1 text-[13px] font-semibold" style={{ color: BLUE }} data-testid="wfh-all-form">
                            <FileText size={15} /> ดูแบบฟอร์ม
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {data?.pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-[13px]" style={{ color: SLATE }}>
            <span>หน้า {data.page} / {data.pages}</span>
            <button type="button" disabled={data.page <= 1} onClick={() => setParams({ page: data.page - 1 })} aria-label="หน้าก่อน" className={`${BTN_SECONDARY} !min-h-[40px] !px-3`}><ChevronLeft size={16} /></button>
            <button type="button" disabled={data.page >= data.pages} onClick={() => setParams({ page: data.page + 1 })} aria-label="หน้าถัดไป" className={`${BTN_SECONDARY} !min-h-[40px] !px-3`}><ChevronRight size={16} /></button>
          </div>
        )}
      </div>
    </div>
  );
}
