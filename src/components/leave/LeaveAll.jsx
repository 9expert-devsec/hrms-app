"use client";

/**
 * การลาทั้งหมด (round 55, `leave_all` — HR and superadmin; Figma
 * "การลาทั้งหมด (HR)"): every leave overlapping the chosen period, with
 * ใช้สิทธิ์ ("5/6" — lib/leave/usage.js) and ส่งออก Excel of every matching
 * row. The filters live in the URL search params ONLY: read from the URL on
 * every render, written back with router.replace — never copied into state.
 * The search box is an uncontrolled input that writes `q` after a pause.
 * Desktop: a table; phones: stacked cards (no sideways scrolling).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight, Download, FileText, Loader2, Search } from "lucide-react";
import PersonAvatar from "../PersonAvatar";
import PeriodFilter from "../hr/PeriodFilter";
import { BLUE, BTN_PRIMARY, BTN_SECONDARY, INPUT, LINE, MUTED, NAVY, PAGE, PAGE_BG, SLATE } from "../hr/hrUi";
import { STATUS_CHIPS } from "@/lib/leave/flow";
import { thaiDateRange, thaiDateShort } from "@/lib/leave/format";
import { LEAVE_ALL_STATUSES, leaveAllParams, readLeaveAllFilters } from "@/lib/leave/allRules";
import { formatUsageDays, usageText } from "@/lib/leave/usage";
import { periodQuery } from "@/lib/period";

const SEARCH_DELAY_MS = 350;
const CARD = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 16 };
const TH = "px-4 py-3 text-left text-[13px] font-semibold whitespace-nowrap";

/** "21 ธ.ค. 2569 · ครึ่งวันเช้า", "3 ธ.ค. 2569 · 09:00–12:00", "29–30 ธ.ค. 2569". */
function dateText(r) {
  const range = thaiDateRange(r.startDate, r.endDate);
  if (r.unit === "half_day") return `${range} · ครึ่งวัน${r.halfDayPeriod === "afternoon" ? "บ่าย" : "เช้า"}`;
  if (r.unit === "hourly" && r.startTime) return `${range} · ${r.startTime}–${r.endTime}`;
  return range;
}

function Chip({ status }) {
  const c = STATUS_CHIPS[status] || { label: status, bg: "#EEF2F7", color: "#475569" };
  return (
    <span className="inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: c.bg, color: c.color }} data-testid="leave-all-status">
      {c.label}
    </span>
  );
}

/** ใช้สิทธิ์: bold; a pending leave's figure is what it reaches if approved. */
function Usage({ u }) {
  return (
    <span className="whitespace-nowrap font-semibold" style={{ color: u?.pending ? SLATE : NAVY }} title={u?.pending ? "ตัวเลขหากคำขอนี้ได้รับอนุมัติ" : undefined} data-testid="leave-all-usage">
      {usageText(u)}
    </span>
  );
}

function FilterSelect({ value, onChange, label, testid, children }) {
  return (
    <div className="relative w-full sm:w-[170px]">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={`${INPUT} appearance-none pr-9`} data-testid={testid}>
        {children}
      </select>
      <ChevronDown size={17} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" style={{ color: SLATE }} />
    </div>
  );
}

export default function LeaveAll() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const f = useMemo(() => readLeaveAllFilters(new URLSearchParams(qs)), [qs]);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const searchRef = useRef(null);
  const searchTimer = useRef(null);

  /** Write changes to the URL (empty → removed); any filter change goes back to page 1. */
  const setParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(qs);
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "") next.delete(k);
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
    fetch(`/api/leave/all?${qs}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => alive && (j.ok ? setData(j) : setError(j.message || j.error || "โหลดไม่สำเร็จ")))
      .catch(() => alive && setError("โหลดไม่สำเร็จ"));
    return () => {
      alive = false;
    };
  }, [qs]);

  // The search box follows the URL (Back, ล้างตัวกรอง) unless the user is typing in it.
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

  const exportHref = `/api/leave/all/export?${new URLSearchParams({ ...leaveAllParams(f), ...periodQuery(f.period) })}`;
  const loading = !data && !error;
  const rows = data?.rows || [];

  return (
    <div className={PAGE} style={PAGE_BG}>
      <div className="mx-auto max-w-[1200px] space-y-4" data-testid="leave-all">
        <div className="flex flex-wrap items-center gap-3">
          <PeriodFilter value={f.period} onChange={setParams} idPrefix="leave-all" />
          <a href={exportHref} className={`${BTN_PRIMARY} w-full md:ml-auto md:w-auto`} data-testid="leave-all-export" download>
            <Download size={17} /> ส่งออก Excel
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-[280px]">
            <label htmlFor="leave-all-q" className="sr-only">
              ค้นหาชื่อพนักงาน
            </label>
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: MUTED }} />
            <input id="leave-all-q" ref={searchRef} type="search" defaultValue={f.q} onChange={onSearch} placeholder="ค้นหาชื่อพนักงาน" className={`${INPUT} pl-10`} data-testid="leave-all-search" />
          </div>
          <FilterSelect value={f.dept} onChange={(dept) => setParams({ dept })} label="แผนก" testid="leave-all-dept">
            <option value="">ทุกแผนก</option>
            {(data?.departments || []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
            <option value="none">ไม่ระบุแผนก</option>
          </FilterSelect>
          <FilterSelect value={f.type} onChange={(type) => setParams({ type })} label="ประเภทการลา" testid="leave-all-type">
            <option value="">ทุกประเภทการลา</option>
            {(data?.types || []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.active ? "" : " (ปิดใช้งาน)"}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect value={f.status} onChange={(status) => setParams({ status })} label="สถานะ" testid="leave-all-status-filter">
            <option value="">ทุกสถานะ</option>
            {LEAVE_ALL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_CHIPS[s].label}
              </option>
            ))}
          </FilterSelect>
          <button type="button" onClick={() => router.replace(pathname, { scroll: false })} className="min-h-[44px] px-1 text-[14px] font-semibold" style={{ color: BLUE }} data-testid="leave-all-clear">
            ล้างตัวกรอง
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded-xl px-3 py-2 text-[13px]" style={{ background: "#FEF2F2", color: "#B91C1C" }}>
            {error}
          </p>
        )}

        <div style={{ ...CARD, overflow: "hidden" }}>
          {loading ? (
            <div className="flex justify-center py-14">
              <Loader2 size={22} className="animate-spin" style={{ color: BLUE }} />
            </div>
          ) : !data ? null : rows.length === 0 ? (
            <p className="py-14 text-center text-[14px]" style={{ color: SLATE }} data-testid="leave-all-empty">
              ไม่มีรายการลาตามตัวกรองนี้
            </p>
          ) : (
            <>
              <table className="hidden w-full border-collapse lg:table" data-testid="leave-all-table">
                <thead>
                  <tr style={{ background: "#F8FAFD", color: SLATE }}>
                    <th className={TH}>พนักงาน</th>
                    <th className={TH}>ประเภท</th>
                    <th className={TH}>วันที่ลา</th>
                    <th className={TH}>จำนวน</th>
                    <th className={TH}>ใช้สิทธิ์</th>
                    <th className={TH}>สถานะ</th>
                    <th className={TH}>ยื่นเมื่อ</th>
                    <th className={TH}>เอกสาร</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r._id} style={{ borderTop: `1px solid ${LINE}` }} data-testid="leave-all-row">
                      <td className="max-w-[230px] px-4 py-3 align-top">
                        <p className="truncate text-[14px] font-semibold" style={{ color: NAVY }}>
                          {r.employee.name}
                        </p>
                        <p className="truncate text-[12px]" style={{ color: SLATE }}>
                          {r.employee.deptName}
                        </p>
                      </td>
                      <td className="px-4 py-3 align-top text-[14px]" style={{ color: NAVY }}>
                        {r.leaveTypeName}
                      </td>
                      <td className="px-4 py-3 align-top text-[14px]" style={{ color: NAVY }}>
                        {dateText(r)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top text-[14px]" style={{ color: NAVY }}>
                        {formatUsageDays(r.days)} วัน
                      </td>
                      <td className="px-4 py-3 align-top text-[14px]">
                        <Usage u={r.usage} />
                      </td>
                      <td className="px-4 py-3 align-top">
                        <Chip status={r.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top text-[14px]" style={{ color: NAVY }}>
                        {thaiDateShort(r.createdAt, { weekday: false })}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top">
                        <Link href={`/dashboard/leave/document?id=${r._id}`} className="text-[14px] font-semibold" style={{ color: BLUE }} data-testid="leave-all-doc">
                          ดูใบลา
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className="lg:hidden" data-testid="leave-all-cards">
                {rows.map((r, i) => (
                  <li key={r._id} className="space-y-2 px-4 py-3.5" style={{ borderTop: i ? `1px solid ${LINE}` : undefined }} data-testid="leave-all-card">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <PersonAvatar src={r.employee.photoUrl} crop={r.employee.photoCrop} name={r.employee.name} size={34} />
                        <div className="min-w-0">
                          <p className="truncate text-[14px] font-semibold" style={{ color: NAVY }}>
                            {r.employee.name}
                          </p>
                          <p className="truncate text-[12px]" style={{ color: SLATE }}>
                            {r.employee.deptName}
                          </p>
                        </div>
                      </div>
                      <Chip status={r.status} />
                    </div>
                    <p className="text-[14px]" style={{ color: NAVY }}>
                      <b>{r.leaveTypeName}</b> · {dateText(r)}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]" style={{ color: SLATE }}>
                      <span>
                        จำนวน <b style={{ color: NAVY }}>{formatUsageDays(r.days)} วัน</b>
                      </span>
                      <span>
                        ใช้สิทธิ์ <Usage u={r.usage} />
                      </span>
                      <span>ยื่นเมื่อ {thaiDateShort(r.createdAt, { weekday: false })}</span>
                      <Link href={`/dashboard/leave/document?id=${r._id}`} className="ml-auto inline-flex items-center gap-1 font-semibold" style={{ color: BLUE }}>
                        <FileText size={15} /> ดูใบลา
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {data && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]" style={{ color: SLATE }}>
            <span data-testid="leave-all-total">ทั้งหมด {data.total} รายการ</span>
            {data.pages > 1 && (
              <div className="flex items-center gap-2" data-testid="leave-all-pager">
                <span>
                  หน้า {data.page} / {data.pages}
                </span>
                <button type="button" disabled={data.page <= 1} onClick={() => setParams({ page: data.page - 1 })} aria-label="หน้าก่อน" className={`${BTN_SECONDARY} !min-h-[40px] !px-3`}>
                  <ChevronLeft size={16} />
                </button>
                <button type="button" disabled={data.page >= data.pages} onClick={() => setParams({ page: data.page + 1 })} aria-label="หน้าถัดไป" className={`${BTN_SECONDARY} !min-h-[40px] !px-3`}>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
            <span className="w-full text-[12px] md:w-auto" style={{ color: MUTED }}>
              ส่งออก Excel ได้ทุกรายการที่ตรงกับตัวกรอง ไม่ใช่แค่หน้าที่แสดง · ใช้สิทธิ์ของคำขอที่รออนุมัติ = ตัวเลขหากได้รับอนุมัติ
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
