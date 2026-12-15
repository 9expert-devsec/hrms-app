"use client";

import { ArrowDown, ArrowUp, Download, Search } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY } from "../../../../../components/hr/hrUi";

const COMPACT = "touch-44 !min-h-[38px] whitespace-nowrap !px-3.5 !text-[13px]";

/**
 * Search, department filter, counts and actions above the chart.
 * `search`: { query, people, total, index } — `people` counts people, `total`
 * the places they appear (one person can head several departments).
 */
export default function OrgToolbar({ search, onQuery, onStep, departments, deptId, onDept, counts, onCollapseAll, onExpandAll, onExport, exporting }) {
  const searching = search.query.trim() !== "";

  const onKeyDown = (e) => {
    if (e.nativeEvent.isComposing) return;
    const step = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    onStep(step);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-2xl border border-[#E6EBF2] bg-white px-4 py-3">
      <div className="relative w-full sm:w-[290px]">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5E6A7E]" aria-hidden />
        <input
          type="search"
          value={search.query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="ค้นหาชื่อ ชื่อเล่น หรือตำแหน่ง"
          aria-label="ค้นหาชื่อ ชื่อเล่น หรือตำแหน่ง"
          className="touch-44 h-[38px] w-full rounded-xl border border-[#D6E0F0] pl-9 pr-3 text-[13px]"
        />
      </div>

      {searching && (
        <div className="flex items-center gap-1.5 whitespace-nowrap text-[12px] text-[#5E6A7E]">
          <span role="status" className={search.people ? "font-semibold text-[#005CFF]" : ""}>พบ {search.people} คน</span>
          {search.total > 1 && (
            <>
              <StepButton label="ผลก่อนหน้า" onClick={() => onStep(-1)} icon={ArrowUp} />
              <StepButton label="ผลถัดไป" onClick={() => onStep(1)} icon={ArrowDown} />
              <span title="ตำแหน่งในผังที่กำลังแสดง">จุดที่ {search.index + 1}/{search.total}</span>
            </>
          )}
        </div>
      )}

      <select
        value={deptId}
        onChange={(e) => onDept(e.target.value)}
        aria-label="แผนก"
        className="touch-44 h-[38px] w-[150px] max-w-full rounded-xl border border-[#D6E0F0] px-2.5 text-[13px] font-medium"
      >
        <option value="">ทุกแผนก</option>
        {departments.map((d) => (
          <option key={d.id} value={d.id}>{d.name}</option>
        ))}
      </select>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 sm:ml-auto">
        <span data-testid="org-counts" className="whitespace-nowrap text-[12px] font-medium text-[#5E6A7E]">
          {counts.people} คน · {counts.departments} แผนก
        </span>
        <button type="button" onClick={onCollapseAll} className={`${BTN_SECONDARY} ${COMPACT}`}>ยุบทั้งหมด</button>
        <button type="button" onClick={onExpandAll} className={`${BTN_SECONDARY} ${COMPACT}`}>ขยายทั้งหมด</button>
        <button type="button" onClick={onExport} disabled={exporting} className={`${BTN_PRIMARY} ${COMPACT}`}>
          <Download size={15} aria-hidden /> {exporting ? "กำลังสร้าง…" : "Export PNG"}
        </button>
      </div>
    </div>
  );
}

function StepButton({ label, onClick, icon: Icon }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="touch-40 flex h-7 w-7 items-center justify-center rounded-lg text-[#5E6A7E] hover:bg-[#F1F4F9]">
      <Icon size={14} aria-hidden />
    </button>
  );
}
