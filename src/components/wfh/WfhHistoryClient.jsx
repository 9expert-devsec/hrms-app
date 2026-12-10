"use client";

/** คำขอ Work from home ทั้งหมดของฉัน (round 47): วันที่ · จำนวน · สาเหตุ · สถานะ, by year. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { BLUE, INPUT, LINE, NAVY, SLATE } from "../hr/hrUi";
import { formatLeaveAmount, leavePeriodText } from "@/lib/leave/format";
import { STATUS_CHIPS } from "@/lib/leave/flow";
import { WFH_REASON_SHORT } from "@/lib/wfh/rules";

export default function WfhHistoryClient() {
  const [year, setYear] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    fetch(`/api/wfh/history${year ? `?year=${year}` : ""}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => (j.ok ? setData(j) : setError(j.message || "โหลดไม่สำเร็จ")))
      .catch(() => setError("โหลดไม่สำเร็จ"));
  }, [year]);

  return (
    <div className="space-y-4" data-testid="wfh-history">
      <Link href="/dashboard/wfh" className="inline-flex min-h-[44px] items-center gap-1 text-[14px]" style={{ color: SLATE }}>
        <ArrowLeft size={15} /> ขอ Work from home
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[20px] font-bold" style={{ color: NAVY }}>คำขอ Work from home ทั้งหมดของฉัน</h1>
        {data?.years?.length > 0 && (
          <label className="flex items-center gap-2 text-[14px]" style={{ color: SLATE }}>
            ปี พ.ศ.
            <select value={String(data.year)} onChange={(e) => setYear(e.target.value)} className={`${INPUT} w-auto`} data-testid="wfh-history-year">
              {data.years.map((y) => (
                <option key={y} value={y}>{y + 543}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="overflow-hidden rounded-[18px] bg-white" style={{ border: `1px solid ${LINE}` }}>
        {error ? (
          <p className="p-6 text-[14px]" style={{ color: "#B91C1C" }}>{error}</p>
        ) : !data ? (
          <div className="flex justify-center p-10"><Loader2 className="animate-spin" size={20} style={{ color: BLUE }} /></div>
        ) : !data.items.length ? (
          <p className="p-8 text-center text-[14px]" style={{ color: SLATE }}>ไม่มีคำขอในปีนี้</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[14px]">
              <thead>
                <tr style={{ background: "#F8FAFD", color: SLATE }}>
                  {["วันที่", "จำนวน", "สาเหตุ", "สถานะ"].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-[13px] font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => {
                  const c = STATUS_CHIPS[r.status] || { label: r.status, bg: "#EEF2F7", color: "#475569" };
                  return (
                    <tr key={r._id} style={{ borderTop: `1px solid ${LINE}`, color: NAVY }} data-testid="wfh-history-row">
                      <td className="px-4 py-3">
                        <Link href={`/dashboard/wfh?id=${r._id}`} className="underline-offset-2 hover:underline">{leavePeriodText(r)}</Link>
                      </td>
                      <td className="px-4 py-3">{formatLeaveAmount(r.totalHours, { unit: r.unit, hoursPerDay: data.hoursPerDay })}</td>
                      <td className="px-4 py-3">{WFH_REASON_SHORT[r.reasonType] || "-"}</td>
                      <td className="px-4 py-3">
                        <span className="rounded-full px-2.5 py-0.5 text-[12px] font-semibold" style={{ background: c.bg, color: c.color }}>{c.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
