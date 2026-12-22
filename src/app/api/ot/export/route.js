// src/app/api/ot/export/route.js — ส่งออก Excel of OT ทั้งหมด (round 45), for payroll.
// Same filters and order as the page. Round 54: sheets "OT วันธรรมดา", "OT วันหยุด" and "สรุปรายคน"
// (split hours), each list sheet ending with its total. Never bank details, address, birthday
// or other private data — only what payroll needs to pay OT.
import ExcelJS from "exceljs";
import { requirePageApi } from "@/lib/rbac/guard";
import dbConnect from "@/lib/mongoose";
import { otExportData } from "@/lib/ot/records";
import { otErrorResponse } from "@/lib/ot/http";
import { slashDateTh, slashDateTimeTh } from "@/lib/ot/format";

export const dynamic = "force-dynamic";

const LIST_COLUMNS = [
  { header: "ลำดับ", key: "no", width: 7 },
  { header: "รหัสพนักงาน", key: "code", width: 13, text: true },
  { header: "ชื่อ-นามสกุล (ไทย)", key: "name", width: 30 },
  { header: "ชื่อเล่น", key: "nickName", width: 11 },
  { header: "แผนก", key: "dept", width: 26 },
  { header: "ตำแหน่ง", key: "position", width: 26 },
  { header: "วันที่ทำ", key: "date", width: 13 },
  { header: "จำนวนชั่วโมง", key: "hours", width: 13, hours: true },
  { header: "งานที่ทำ", key: "tasks", width: 60, wrap: true },
  { header: "บันทึกเมื่อ", key: "recordedAt", width: 18 },
];
// Round 54: the holiday sheet adds the holiday's reason and whether an approved OT request exists.
const HOLIDAY_COLUMNS = [
  ...LIST_COLUMNS.slice(0, 7),
  { header: "ประเภทวันหยุด", key: "dayReason", width: 22 },
  ...LIST_COLUMNS.slice(7),
  { header: "คำขอ OT", key: "request", width: 10 },
];
const SUMMARY_COLUMNS = [
  { header: "รหัสพนักงาน", key: "code", width: 13, text: true },
  { header: "ชื่อ-นามสกุล", key: "name", width: 30 },
  { header: "แผนก", key: "dept", width: 26 },
  { header: "จำนวนครั้ง", key: "count", width: 12 },
  { header: "วันธรรมดา (ชม.)", key: "weekdayHours", width: 16, hours: true },
  { header: "วันหยุด (ชม.)", key: "holidayHours", width: 14, hours: true },
  { header: "รวม (ชม.)", key: "hours", width: 12, hours: true },
];
const round2 = (n) => Math.round(n * 100) / 100;

function sheet(wb, name, columns) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map(({ header, key, width }) => ({ header, key, width }));
  ws.getRow(1).font = { bold: true };
  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.text) col.numFmt = "@"; // codes keep leading zeros
    if (c.hours) col.numFmt = "0.0";
    if (c.wrap) col.alignment = { wrapText: true, vertical: "top" };
  });
  return ws;
}

export async function GET(req) {
  const gate = await requirePageApi("ot_all");
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const { filters, weekday, holiday, people } = await otExportData(new URL(req.url).searchParams);

    const wb = new ExcelJS.Workbook();
    wb.created = new Date();
    // Round 54: weekday and holiday OT are paid at different rates — never on one sheet.
    const listSheet = (name, columns, rows) => {
      const ws = sheet(wb, name, columns);
      rows.forEach((r, i) => {
        const row = ws.addRow({
          no: i + 1,
          code: r.employee.code,
          name: r.employee.name,
          nickName: r.employee.nickName,
          dept: r.employee.deptName,
          position: r.employee.position,
          date: slashDateTh(r.date),
          dayReason: r.dayReason || "",
          hours: Number(r.hours),
          tasks: r.tasks.join("\n"),
          recordedAt: slashDateTimeTh(r.createdAt),
          request: r.hasApprovedRequest ? "มี" : "ไม่มี",
        });
        row.alignment = { vertical: "top" };
        row.getCell("tasks").alignment = { wrapText: true, vertical: "top" };
      });
      const total = ws.addRow({ name: `รวม ${rows.length} รายการ`, hours: round2(rows.reduce((s, r) => s + Number(r.hours), 0)) });
      total.font = { bold: true };
    };
    listSheet("OT วันธรรมดา", LIST_COLUMNS, weekday);
    listSheet("OT วันหยุด", HOLIDAY_COLUMNS, holiday);

    const summary = sheet(wb, "สรุปรายคน", SUMMARY_COLUMNS);
    for (const p of people) summary.addRow({ code: p.code, name: p.name, dept: p.deptName, count: p.count, weekdayHours: p.weekdayHours, holidayHours: p.holidayHours, hours: p.hours });
    const total = summary.addRow({
      name: "รวม",
      count: people.reduce((s, p) => s + p.count, 0),
      weekdayHours: round2(people.reduce((s, p) => s + p.weekdayHours, 0)),
      holidayHours: round2(people.reduce((s, p) => s + p.holidayHours, 0)),
      hours: round2(people.reduce((s, p) => s + p.hours, 0)),
    });
    total.font = { bold: true };

    const buffer = await wb.xlsx.writeBuffer();
    const filename = `OT-${filters.from}-${filters.to}.xlsx`;
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return otErrorResponse(e, "GET /api/ot/export");
  }
}
