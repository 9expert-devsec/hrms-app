// src/app/api/wfh/export/route.js — ส่งออก Excel of Work from home ทั้งหมด (round 48).
// Same filters and order as the page. Never the address or contact details.
import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { requirePageApi } from "@/lib/rbac/guard";
import dbConnect from "@/lib/mongoose";
import { leaveErrorResponse } from "@/lib/leave/requests";
import { STATUS_CHIPS } from "@/lib/leave/flow";
import { slashDateTh, slashDateTimeTh } from "@/lib/ot/format";
import { wfhExportData } from "@/lib/wfh/all";
import { WFH_REASON_SHORT, wfhUnitText } from "@/lib/wfh/rules";

export const dynamic = "force-dynamic";

const LIST_COLUMNS = [
  { header: "ลำดับ", key: "no", width: 7 },
  { header: "รหัสพนักงาน", key: "code", width: 13, text: true },
  { header: "ชื่อ-นามสกุล", key: "name", width: 30 },
  { header: "แผนก", key: "dept", width: 26 },
  { header: "ตั้งแต่วันที่", key: "from", width: 13 },
  { header: "ถึงวันที่", key: "to", width: 13 },
  { header: "รูปแบบ", key: "unit", width: 22 },
  { header: "จำนวน", key: "days", width: 10, days: true },
  { header: "สาเหตุ", key: "reason", width: 18 },
  { header: "รายละเอียดสาเหตุ", key: "detail", width: 40, wrap: true },
  { header: "สถานะ", key: "status", width: 14 },
  { header: "ส่งเมื่อ", key: "submitted", width: 18 },
];
const SUMMARY_COLUMNS = [
  { header: "รหัส", key: "code", width: 13, text: true },
  { header: "ชื่อ", key: "name", width: 30 },
  { header: "แผนก", key: "dept", width: 26 },
  { header: "จำนวนครั้ง", key: "count", width: 12 },
  { header: "รวมวัน", key: "days", width: 12, days: true },
];

function sheet(wb, name, columns) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map(({ header, key, width }) => ({ header, key, width }));
  ws.getRow(1).font = { bold: true };
  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.text) col.numFmt = "@";
    if (c.days) col.numFmt = "0.###";
    if (c.wrap) col.alignment = { wrapText: true, vertical: "top" };
  });
  return ws;
}

const round = (n) => Math.round(n * 1000) / 1000;

export async function GET(req) {
  const gate = await requirePageApi("wfh_all");
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const { filters, rows, summary, hoursPerDay } = await wfhExportData(new URL(req.url).searchParams);
    const wb = new ExcelJS.Workbook();
    wb.created = new Date();
    const list = sheet(wb, "รายการ", LIST_COLUMNS);
    rows.forEach((r, i) => {
      list.addRow({
        no: i + 1,
        code: r.employee.code,
        name: r.employee.name,
        dept: r.employee.deptName,
        from: slashDateTh(r.startDate),
        to: slashDateTh(r.endDate),
        unit: wfhUnitText(r),
        days: round((r.totalHours || 0) / hoursPerDay), // days; a partial day = hours / hours-per-day
        reason: WFH_REASON_SHORT[r.reasonType] || "-",
        detail: r.reasonDetail,
        status: STATUS_CHIPS[r.status]?.label || r.status,
        submitted: slashDateTimeTh(r.submittedAt),
      });
    });
    const sum = sheet(wb, "สรุปรายคน", SUMMARY_COLUMNS);
    for (const p of summary) sum.addRow({ code: p.code, name: p.name, dept: p.deptName, count: p.count, days: round(p.hours / hoursPerDay) });
    const total = sum.addRow({ name: "รวม", count: summary.reduce((s, p) => s + p.count, 0), days: round(summary.reduce((s, p) => s + p.hours, 0) / hoursPerDay) });
    total.font = { bold: true };

    const buffer = await wb.xlsx.writeBuffer();
    const filename = `WFH-${filters.from}-${filters.to}.xlsx`;
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const { body, status } = leaveErrorResponse(err, "GET /api/wfh/export");
    return NextResponse.json(body, { status });
  }
}
