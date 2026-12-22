// src/app/api/leave/all/export/route.js — ส่งออก Excel of การลาทั้งหมด (round 55, leave_all).
// EVERY row matching the page's filters (same function, same order). Never the leave reason or
// the attachments (they can hold health details), never signatures.
import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { requirePageApi } from "@/lib/rbac/guard";
import dbConnect from "@/lib/mongoose";
import { leaveErrorResponse } from "@/lib/leave/requests";
import { STATUS_CHIPS } from "@/lib/leave/flow";
import { slashDateTh, slashDateTimeTh } from "@/lib/ot/format";
import { leaveExportData } from "@/lib/leave/all";
import { periodSlug } from "@/lib/period";

export const dynamic = "force-dynamic";

const COLUMNS = [
  { header: "ลำดับ", key: "no", width: 7 },
  { header: "รหัสพนักงาน", key: "code", width: 13, text: true },
  { header: "ชื่อ-นามสกุล", key: "name", width: 30 },
  { header: "ชื่อเล่น", key: "nickName", width: 11 },
  { header: "แผนก", key: "dept", width: 26 },
  { header: "ประเภทการลา", key: "type", width: 18 },
  { header: "วันที่เริ่ม", key: "from", width: 13 },
  { header: "วันที่สิ้นสุด", key: "to", width: 13 },
  { header: "ช่วงเวลา", key: "period", width: 16 },
  { header: "จำนวนวัน", key: "days", width: 11, num: true },
  { header: "ใช้ไปแล้ว", key: "used", width: 11, num: true },
  { header: "สิทธิ์ทั้งปี", key: "quota", width: 11, num: true },
  { header: "สถานะ", key: "status", width: 14 },
  { header: "ยื่นเมื่อ", key: "submitted", width: 18 },
];

/** ช่วงเวลา: เต็มวัน / ครึ่งวันเช้า / ครึ่งวันบ่าย / 09:00–12:00. */
function periodText(r) {
  if (r.unit === "half_day") return r.halfDayPeriod === "afternoon" ? "ครึ่งวันบ่าย" : "ครึ่งวันเช้า";
  if (r.unit === "hourly") return `${r.startTime || ""}–${r.endTime || ""}`;
  return "เต็มวัน";
}

export async function GET(req) {
  const gate = await requirePageApi("leave_all");
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const { filters, rows } = await leaveExportData(new URL(req.url).searchParams);
    const wb = new ExcelJS.Workbook();
    wb.created = new Date();
    const ws = wb.addWorksheet("การลา", { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = COLUMNS.map(({ header, key, width }) => ({ header, key, width }));
    ws.getRow(1).font = { bold: true };
    COLUMNS.forEach((c, i) => {
      if (c.text) ws.getColumn(i + 1).numFmt = "@";
      if (c.num) ws.getColumn(i + 1).numFmt = "0.##";
    });
    rows.forEach((r, i) => {
      ws.addRow({
        no: i + 1,
        code: r.employee.code,
        name: r.employee.name,
        nickName: r.employee.nickName || "",
        dept: r.employee.deptName,
        type: r.leaveTypeName,
        from: slashDateTh(r.startDate),
        to: slashDateTh(r.endDate),
        period: periodText(r),
        days: r.days,
        used: r.usage ? r.usage.usedDays : "–",
        quota: r.usage ? (r.usage.quotaDays == null ? "ไม่จำกัด" : r.usage.quotaDays) : "–",
        status: STATUS_CHIPS[r.status]?.label || r.status,
        submitted: slashDateTimeTh(r.createdAt),
      });
    });
    const buffer = await wb.xlsx.writeBuffer();
    const filename = `Leave-${periodSlug(filters.period)}.xlsx`;
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const { body, status } = leaveErrorResponse(err, "GET /api/leave/all/export");
    return NextResponse.json(body, { status });
  }
}
