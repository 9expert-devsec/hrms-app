// src/app/api/offsite/all/export/route.js — ส่งออก Excel of คำขอทำงานนอกสถานที่ทั้งหมด (round 55, offsite_hr).
// EVERY request matching the list's filters (lib/offsite.js offsiteAllQuery — the same query as the
// page), drafts never included. Sheets "คำขอ" and "รายชื่อผู้ปฏิบัติงาน" (one row per member). No signatures.
import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongoose";
import { requirePageApi } from "@/lib/rbac/guard";
import { offsiteErrorResponse, offsiteExportData } from "@/lib/offsite";
import { MEMBER_STATUS_LABELS, STATUS_LABELS, allowanceText, currentStepText, readOffsiteAllFilters } from "@/lib/offsiteRules";
import { slashDateTh } from "@/lib/ot/format";
import { periodSlug } from "@/lib/period";

export const dynamic = "force-dynamic";

const REQUEST_COLUMNS = [
  { header: "เลขที่", key: "docNo", width: 16 },
  { header: "ชื่องาน", key: "jobName", width: 36 },
  { header: "วันที่ทำงาน", key: "workDate", width: 13 },
  { header: "เวลา", key: "time", width: 13 },
  { header: "สถานที่", key: "place", width: 30 },
  { header: "ผู้สร้าง", key: "creator", width: 26 },
  { header: "แผนก", key: "dept", width: 24 },
  { header: "หัวหน้าทีม", key: "leader", width: 26 },
  { header: "จำนวนคน", key: "count", width: 10 },
  { header: "สถานะ", key: "status", width: 18 },
  { header: "ขั้นปัจจุบัน", key: "step", width: 16 },
  { header: "การเบิกเบี้ยเลี้ยง", key: "allowance", width: 40 },
];
const MEMBER_COLUMNS = [
  { header: "เลขที่", key: "docNo", width: 16 },
  { header: "ชื่องาน", key: "jobName", width: 36 },
  { header: "วันที่ทำงาน", key: "workDate", width: 13 },
  { header: "ชื่อ-นามสกุล", key: "name", width: 30 },
  { header: "หน้าที่", key: "duty", width: 30 },
  { header: "สถานะตอบรับ", key: "status", width: 14 },
];

function sheet(wb, name, columns) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns;
  ws.getRow(1).font = { bold: true };
  return ws;
}

export async function GET(req) {
  const gate = await requirePageApi("offsite_hr");
  if (gate.res) return gate.res;
  try {
    await dbConnect();
    const f = readOffsiteAllFilters(new URL(req.url).searchParams);
    const rows = await offsiteExportData(f);
    const wb = new ExcelJS.Workbook();
    wb.created = new Date();
    const reqs = sheet(wb, "คำขอ", REQUEST_COLUMNS);
    const people = sheet(wb, "รายชื่อผู้ปฏิบัติงาน", MEMBER_COLUMNS);
    for (const r of rows) {
      const docNo = r.docNo || "ยังไม่ออกเลข";
      const workDate = slashDateTh(r.workDate);
      reqs.addRow({
        docNo,
        jobName: r.jobName,
        workDate,
        time: r.startTime && r.endTime ? `${r.startTime}–${r.endTime}` : "",
        place: r.placeName,
        creator: r.creatorNameTh,
        dept: r.creatorDepartment,
        leader: r.leaderName,
        count: r.memberCount,
        status: STATUS_LABELS[r.status] || r.status,
        step: currentStepText(r),
        allowance: allowanceText(r.hrSummary),
      });
      for (const m of r.members) people.addRow({ docNo, jobName: r.jobName, workDate, name: m.name, duty: m.duty, status: MEMBER_STATUS_LABELS[m.status] || m.status });
    }
    const buffer = await wb.xlsx.writeBuffer();
    const filename = `Offsite-${periodSlug(f.period)}.xlsx`;
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    const { body, status } = offsiteErrorResponse(e, "export");
    return NextResponse.json(body, { status });
  }
}
