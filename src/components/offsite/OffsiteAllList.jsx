"use client";

/**
 * คำขอทำงานนอกสถานที่ทั้งหมด (offsite_hr). Round 55 (Figma "คำขอทำงานนอก
 * สถานที่ทั้งหมด (HR)"): the period filter (ทั้งหมด / วัน / เดือน / ปี /
 * กำหนดช่วง, matched on workDate) replaces the month input, ส่งออก Excel of
 * every matching request, and the filters live in the URL ONLY — read from
 * useSearchParams on every render and written back with router.replace,
 * never copied into state (reload and Back keep them). Paging and filtering
 * run on the server (offsiteAllQuery — the export uses the same query).
 * Live refresh: the version watch reloads quietly when anything changes.
 * Desktop: a table; phones: stacked cards.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight, Download, Loader2, Search } from "lucide-react";
import PeriodFilter from "../hr/PeriodFilter";
import { BLUE, BTN_PRIMARY, BTN_SECONDARY, INPUT, LINE, MUTED, NAVY, PAGE, PAGE_BG, SLATE } from "../hr/hrUi";
import { ALL_LIST_STATUSES, STATUS_LABELS, currentStepText, formatWorkDateTh, offsiteAllParams, readOffsiteAllFilters } from "@/lib/offsiteRules";
import { periodQuery } from "@/lib/period";
import { useVersionWatch } from "../useVisibilityPoll";
import { LiveToast, StatusChip, api } from "./ui";

const TOAST_MS = 3000;
const SEARCH_DELAY_MS = 350;
const CARD = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 16 };
const TH = "px-4 py-3 text-left text-[13px] font-semibold whitespace-nowrap";

function FilterSelect({ value, onChange, label, testid, children }) {
  return (
    <div className="relative w-full sm:w-[180px]">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={`${INPUT} appearance-none pr-9`} data-testid={testid}>
        {children}
      </select>
      <ChevronDown size={17} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" style={{ color: SLATE }} />
    </div>
  );
}

export default function OffsiteAllList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const f = useMemo(() => readOffsiteAllFilters(new URLSearchParams(qs)), [qs]);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(false);
  const toastTimer = useRef(null);
  const searchRef = useRef(null);
  const searchTimer = useRef(null);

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

  // `quiet`: a live refresh — the table stays on screen while it reloads.
  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setError("");
      await api(`/api/offsite/all?${qs}`)
        .then(setData)
        .catch((e) => setError(e.message));
    },
    [qs]
  );
  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => () => clearTimeout(toastTimer.current), []);
  useVersionWatch("/api/offsite/version?scope=all", data?.version || "", async () => {
    await load(true);
    setToast(true);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(false), TOAST_MS);
  });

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

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const items = data?.items || [];
  const exportHref = `/api/offsite/all/export?${new URLSearchParams({ ...offsiteAllParams(f), ...periodQuery(f.period) })}`;
  const departments = data?.departments || (f.department ? [f.department] : []);
  const docLink = (it) => (
    <Link href={`/dashboard/offsite/${it._id}`} className="font-semibold" style={{ color: BLUE }} data-testid="offsite-all-doc">
      {it.docNo || "ยังไม่ออกเลข"}
    </Link>
  );

  return (
    <div className={PAGE} style={PAGE_BG}>
      <LiveToast show={toast} />
      <div className="mx-auto max-w-[1200px] space-y-4" data-testid="offsite-all">
        <div className="flex flex-wrap items-center gap-3">
          <PeriodFilter value={f.period} onChange={setParams} idPrefix="offsite-all" />
          <a href={exportHref} className={`${BTN_PRIMARY} w-full md:ml-auto md:w-auto`} data-testid="offsite-all-export" download>
            <Download size={17} /> ส่งออก Excel
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-[280px]">
            <label htmlFor="offsite-all-q" className="sr-only">
              ค้นหา
            </label>
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: MUTED }} />
            <input id="offsite-all-q" ref={searchRef} type="search" defaultValue={f.q} onChange={onSearch} placeholder="เลขที่ / ชื่องาน / ชื่อคน" className={`${INPUT} pl-10`} data-testid="offsite-all-search" />
          </div>
          <FilterSelect value={f.department} onChange={(department) => setParams({ department })} label="แผนก" testid="offsite-all-dept">
            <option value="">ทุกแผนก</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect value={f.status} onChange={(status) => setParams({ status })} label="สถานะ" testid="offsite-all-status">
            <option value="">ทุกสถานะ</option>
            {ALL_LIST_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </FilterSelect>
          <button type="button" onClick={() => router.replace(pathname, { scroll: false })} className="min-h-[44px] px-1 text-[14px] font-semibold" style={{ color: BLUE }} data-testid="offsite-all-clear">
            ล้างตัวกรอง
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded-xl px-3 py-2 text-[13px]" style={{ background: "#FEF2F2", color: "#B91C1C" }}>
            {error}
          </p>
        )}

        <div style={{ ...CARD, overflow: "hidden" }}>
          {!data && !error ? (
            <div className="flex justify-center py-14">
              <Loader2 size={22} className="animate-spin" style={{ color: BLUE }} />
            </div>
          ) : !data ? null : items.length === 0 ? (
            <p className="py-14 text-center text-[14px]" style={{ color: SLATE }} data-testid="offsite-all-empty">
              ไม่พบคำขอตามเงื่อนไข
            </p>
          ) : (
            <>
              <table className="hidden w-full border-collapse lg:table" data-testid="offsite-all-table">
                <thead>
                  <tr style={{ background: "#F8FAFD", color: SLATE }}>
                    <th className={TH}>เลขที่</th>
                    <th className={TH}>ชื่องาน</th>
                    <th className={TH}>วันที่ทำงาน</th>
                    <th className={TH}>ผู้สร้าง</th>
                    <th className={TH}>แผนก</th>
                    <th className={TH} style={{ textAlign: "right" }}>
                      จำนวนคน
                    </th>
                    <th className={TH}>สถานะ</th>
                    <th className={TH}>ขั้นปัจจุบัน</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it) => (
                    <tr key={it._id} style={{ borderTop: `1px solid ${LINE}`, color: NAVY }} className="text-[14px]" data-testid="offsite-all-row">
                      <td className="whitespace-nowrap px-4 py-3">{docLink(it)}</td>
                      <td className="px-4 py-3">{it.jobName}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatWorkDateTh(it.workDate)}</td>
                      <td className="px-4 py-3">{it.creatorNameTh}</td>
                      <td className="px-4 py-3">{it.creatorDepartment}</td>
                      <td className="px-4 py-3 text-right">{it.memberCount}</td>
                      <td className="px-4 py-3">
                        <StatusChip status={it.status} />
                      </td>
                      <td className="px-4 py-3 text-[13px]" style={{ color: SLATE }}>
                        {currentStepText(it)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className="lg:hidden" data-testid="offsite-all-cards">
                {items.map((it, i) => (
                  <li key={it._id} className="space-y-1.5 px-4 py-3.5 text-[14px]" style={{ borderTop: i ? `1px solid ${LINE}` : undefined, color: NAVY }} data-testid="offsite-all-card">
                    <div className="flex items-start justify-between gap-3">
                      {docLink(it)}
                      <StatusChip status={it.status} />
                    </div>
                    <p className="font-semibold">{it.jobName}</p>
                    <p className="text-[13px]" style={{ color: SLATE }}>
                      {formatWorkDateTh(it.workDate)} · {it.creatorNameTh} · {it.creatorDepartment}
                    </p>
                    <p className="text-[13px]" style={{ color: SLATE }}>
                      {it.memberCount} คน · ขั้นปัจจุบัน: {currentStepText(it)}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {data && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]" style={{ color: SLATE }}>
            <span data-testid="offsite-all-total">ทั้งหมด {data.total} รายการ</span>
            {pages > 1 && (
              <div className="flex items-center gap-2" data-testid="offsite-all-pager">
                <span>
                  หน้า {data.page} / {pages}
                </span>
                <button type="button" disabled={data.page <= 1} onClick={() => setParams({ page: data.page - 1 })} aria-label="หน้าก่อน" className={`${BTN_SECONDARY} !min-h-[40px] !px-3`}>
                  <ChevronLeft size={16} />
                </button>
                <button type="button" disabled={data.page >= pages} onClick={() => setParams({ page: data.page + 1 })} aria-label="หน้าถัดไป" className={`${BTN_SECONDARY} !min-h-[40px] !px-3`}>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
            <span className="w-full text-[12px] md:w-auto" style={{ color: MUTED }}>
              ส่งออก Excel ได้ทุกรายการที่ตรงกับตัวกรอง ไม่ใช่แค่หน้าที่แสดง
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
