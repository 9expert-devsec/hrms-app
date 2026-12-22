/**
 * OT request email templates (round 53) — the WFH emails' layout, OT
 * wording. Pure — no server imports.
 *
 * buildOtEmail(type, ctx) → { subject, html, text }
 *   ctx = { request (plain OtWorkRequest), requesterName, recipientName, url,
 *           approverName?, returnInfo?, replaced? ({ date, startTime, endTime }) }
 */
import { thaiDateShort } from "../leave/format.js";
import { formatOtHours } from "../ot/format.js";
import { timeRangeText } from "../ot/requestRules.js";

export const OT_EMAIL_TYPES = ["ot_approval_pending", "ot_approved", "ot_returned", "ot_cancelled"];

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const dayText = (r) => thaiDateShort(r?.date);

const COPY = {
  ot_approval_pending: (ctx) => ({
    subject: ctx.replaced
      ? `${ctx.requesterName} เปลี่ยนวันทำ OT จาก ${dayText(ctx.replaced)} — รออนุมัติ`
      : `มีคำขอทำ OT รออนุมัติ: ${ctx.requesterName}`,
    intro: [
      ctx.replaced
        ? `${ctx.requesterName} ขอเปลี่ยนวันทำ OT — คำขอนี้ใช้แทนวัน ${dayText(ctx.replaced)} (${timeRangeText(ctx.replaced)}) ซึ่งยกเลิกแล้ว กรุณาพิจารณาอนุมัติ`
        : ctx.request.revision > 1
          ? `${ctx.requesterName} แก้ไขและส่งคำขอทำ OT ใหม่ กรุณาพิจารณาอนุมัติ`
          : `${ctx.requesterName} ส่งคำขอทำ OT กรุณาพิจารณาอนุมัติ`,
      "ผู้อนุมัติ (1) หรือ (2) คนใดคนหนึ่งอนุมัติได้ — คนที่ดำเนินการก่อนเป็นผู้ตัดสิน และไม่มีขั้นฝ่ายบุคคล",
    ],
    button: "พิจารณาคำขอ",
  }),
  ot_approved: (ctx) => ({
    subject: `คำขอทำ OT วันที่ ${dayText(ctx.request)} ได้รับอนุมัติแล้ว`,
    intro: [`${ctx.approverName || "ผู้อนุมัติ"} อนุมัติคำขอทำ OT ของคุณแล้ว`, "ชั่วโมงที่ทำจริงยังบันทึกที่ “OT ของฉัน” เหมือนเดิม"],
    button: "ดูคำขอทำ OT",
  }),
  ot_returned: (ctx) => ({
    subject: `คำขอทำ OT วันที่ ${dayText(ctx.request)} ไม่ได้รับอนุมัติ`,
    intro: ["คำขอทำ OT ของคุณไม่ได้รับอนุมัติ แก้ไขแล้วส่งใหม่ได้ หรือยกเลิกคำขอถ้าไม่ต้องการแล้ว"],
    button: "แก้ไขคำขอ",
  }),
  ot_cancelled: (ctx) => ({
    subject: `แจ้งเพื่อทราบ: ${ctx.requesterName} ยกเลิก OT วันที่ ${dayText(ctx.request)}`,
    intro: [`${ctx.requesterName} ยกเลิกคำขอทำ OT ที่คุณอนุมัติไว้แล้ว ไม่ต้องดำเนินการใด ๆ`],
    button: "ดูคำขอ",
  }),
};

function facts(type, ctx) {
  const r = ctx.request;
  const rows = [
    ["ผู้ขอ", ctx.requesterName],
    ["วันที่ขอทำ", `${dayText(r)}${r.dayReason ? ` (${r.dayReason})` : ""}`],
    ["เวลา", `${timeRangeText(r)} · ${formatOtHours(r.hours)}`],
  ];
  if (type === "ot_approval_pending") {
    rows.push(["งานที่จะทำ", r.work || "-"]);
    if (r.backdated) rows.push(["หมายเหตุ", "ขอย้อนหลัง"]);
    if (ctx.replaced) rows.push(["ใช้แทนวัน", `${dayText(ctx.replaced)} · ${timeRangeText(ctx.replaced)}`], ["เหตุผลที่เปลี่ยน", r.changeReason || "-"]);
  }
  if (type === "ot_returned" && ctx.returnInfo) {
    rows.push(["ไม่อนุมัติโดย", ctx.returnInfo.byName || "-"]);
    rows.push(["เหตุผล", ctx.returnInfo.reason || "-"]);
  }
  return rows;
}

export function buildOtEmail(type, ctx) {
  const copy = COPY[type](ctx);
  const subject = `[HRMS] ${copy.subject}`;
  const rows = facts(type, ctx);
  const rowsHtml = rows
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5E6A7E;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:4px 0;color:#0D1B2A;white-space:pre-line">${esc(v)}</td></tr>`)
    .join("");
  const introHtml = copy.intro.map((p) => `<p style="margin:0 0 12px;color:#0D1B2A">${esc(p)}</p>`).join("");

  const html = `<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:24px;background:#F8FAFD;font-family:Tahoma,'Leelawadee UI','Noto Sans Thai',Arial,sans-serif;font-size:15px;line-height:1.6">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #E2E8F0;border-radius:12px;padding:24px">
    <p style="margin:0 0 4px;color:#2486FF;font-weight:bold">9Expert HRMS · ขอทำ OT</p>
    <p style="margin:0 0 16px;color:#0D1B2A">เรียน ${esc(ctx.recipientName || "")}</p>
    ${introHtml}
    <table role="presentation" style="border-collapse:collapse;font-size:14px">${rowsHtml}</table>
    <p style="margin:24px 0 8px"><a href="${esc(ctx.url)}" style="display:inline-block;background:#005CFF;color:#ffffff;text-decoration:none;font-weight:bold;padding:10px 20px;border-radius:8px">${esc(copy.button)}</a></p>
    <p style="margin:16px 0 0;color:#94A3B8;font-size:12px">อีเมลนี้ส่งอัตโนมัติจากระบบ HRMS กรุณาอย่าตอบกลับ</p>
  </div>
</body></html>`;

  const text = [
    `เรียน ${ctx.recipientName || ""}`,
    "",
    ...copy.intro,
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    `${copy.button}: ${ctx.url}`,
    "",
    "อีเมลนี้ส่งอัตโนมัติจากระบบ HRMS กรุณาอย่าตอบกลับ",
  ].join("\n");

  return { subject, html, text };
}
