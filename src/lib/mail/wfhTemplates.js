/**
 * Work from home email templates (round 47) — the leave emails' layout and
 * events, WFH wording. Pure — no server imports. No signatures, ever.
 *
 * buildWfhEmail(type, ctx) → { subject, html, text }
 *   ctx = { request (plain WfhRequest), requesterName, recipientName, url,
 *           hoursPerDay, returnInfo?, approverName? }
 */
import { formatLeaveAmount, leavePeriodText } from "../leave/format.js";
import { STEP_LABELS } from "../leave/flow.js";
import { wfhReasonText } from "../wfh/rules.js";

export const WFH_EMAIL_TYPES = [
  "wfh_approval_pending",
  "wfh_hr_pending",
  "wfh_ack_pending",
  "wfh_returned",
  "wfh_approved",
  // Round 48: cancel after approval
  "wfh_cancel_pending",
  "wfh_cancel_approved",
  "wfh_cancel_fyi",
  "wfh_cancel_rejected",
];

/** Who asked to cancel, for the copy: "ผู้ขอ" or the approver's name. */
const askerText = (r) => {
  const c = r.cancelRequest || {};
  if (!c.requestedByRole || c.requestedByRole === "owner") return "ผู้ขอ";
  return `${c.requestedByName || "ผู้บังคับบัญชา"} (ผู้อนุมัติ ${c.requestedByRole === "approver2" ? 2 : 1})`;
};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const COPY = {
  wfh_approval_pending: (ctx) => ({
    subject: `มีคำขอ Work from home รออนุมัติ: ${ctx.requesterName}`,
    intro: [
      ctx.request.revision > 1
        ? `${ctx.requesterName} แก้ไขและส่งคำขอ Work from home ใหม่ กรุณาพิจารณาอนุมัติ`
        : `${ctx.requesterName} ส่งคำขอ Work from home กรุณาพิจารณาอนุมัติ`,
      "ผู้อนุมัติ (1) หรือ (2) คนใดคนหนึ่งอนุมัติได้ — คนที่ดำเนินการก่อนเป็นผู้ตัดสิน",
    ],
    button: "พิจารณาคำขอ",
  }),
  wfh_hr_pending: (ctx) => ({
    subject: `มีคำขอ Work from home รอฝ่ายบุคคลอนุมัติ: ${ctx.requesterName}`,
    intro: [
      ctx.request.autoApproved
        ? `${ctx.requesterName} ส่งคำขอ Work from home (ไม่มีขั้นผู้อนุมัติ) รอฝ่ายบุคคลลงนามอนุมัติ`
        : `คำขอ Work from home ของ ${ctx.requesterName} ผ่านการอนุมัติจาก ${ctx.approverName || "ผู้อนุมัติ"} แล้ว รอฝ่ายบุคคลลงนามอนุมัติ`,
    ],
    button: "ตรวจสอบคำขอ",
  }),
  wfh_ack_pending: (ctx) => ({
    subject: `มีคำขอ Work from home รอรับทราบ: ${ctx.requesterName}`,
    intro: [
      `${ctx.approverName || "ผู้อนุมัติอีกท่าน"} อนุมัติคำขอ Work from home ของ ${ctx.requesterName} แล้ว กรุณากดรับทราบเพื่อลงชื่อในแบบฟอร์ม`,
      "การรับทราบไม่บล็อกฝ่ายบุคคล — กดรับทราบได้แม้ฝ่ายบุคคลอนุมัติไปแล้ว",
    ],
    button: "รับทราบคำขอ",
  }),
  wfh_returned: () => ({
    subject: "คำขอ Work from home ของคุณถูกส่งกลับให้แก้ไข",
    intro: ["คำขอ Work from home ของคุณถูกส่งกลับ กรุณาแก้ไขแล้วส่งใหม่ หรือยกเลิกคำขอถ้าไม่ต้องการแล้ว"],
    button: "แก้ไขคำขอ",
  }),
  wfh_approved: () => ({
    subject: "คำขอ Work from home ได้รับอนุมัติแล้ว",
    intro: [
      "คำขอ Work from home ของคุณได้รับอนุมัติครบทุกขั้นแล้ว",
      "การปฏิบัติงานแบบ WFH ต้องปฏิบัติงานเสมือนทำงานอยู่ภายในบริษัทอย่างเคร่งครัด",
      "หากไม่เป็นไปตามที่ขออนุญาต ผู้บังคับบัญชาอาจแจ้งฝ่ายบุคคลเพื่อยกเลิกการอนุญาตได้",
    ],
    button: "ดูคำขอ Work from home",
  }),
  wfh_cancel_pending: (ctx) => ({
    subject: `มีคำขอยกเลิก Work from home: ${ctx.requesterName}`,
    intro: [`${askerText(ctx.request)} ขอยกเลิก Work from home ของ ${ctx.requesterName} ที่อนุมัติแล้ว กรุณาพิจารณา`],
    button: "พิจารณาคำขอยกเลิก",
  }),
  wfh_cancel_approved: () => ({
    subject: "อนุมัติการยกเลิก Work from home แล้ว",
    intro: ["ฝ่ายบุคคลอนุมัติการยกเลิก Work from home ของคุณแล้ว"],
    button: "ดูแบบฟอร์ม WFH",
  }),
  wfh_cancel_fyi: (ctx) => ({
    subject: `แจ้งเพื่อทราบ: Work from home ของ ${ctx.requesterName} ถูกยกเลิก`,
    intro: [`Work from home ของ ${ctx.requesterName} ถูกยกเลิกแล้ว (ฝ่ายบุคคลอนุมัติการยกเลิก) ไม่ต้องดำเนินการใด ๆ`],
    button: "ดูแบบฟอร์ม WFH",
  }),
  wfh_cancel_rejected: (ctx) => ({
    subject: "คำขอยกเลิก Work from home ไม่ได้รับอนุมัติ",
    intro: [`ฝ่ายบุคคลไม่อนุมัติคำขอยกเลิก Work from home ของ ${ctx.requesterName} — คำขอยังมีผลตามเดิม`],
    button: "ดูแบบฟอร์ม WFH",
  }),
};

function facts(type, ctx) {
  const r = ctx.request;
  const rows = [
    ["ผู้ขอ", ctx.requesterName],
    ["ช่วงวันที่", leavePeriodText(r)],
    ["จำนวน", formatLeaveAmount(r.totalHours, { unit: r.unit, hoursPerDay: ctx.hoursPerDay })],
  ];
  if (type.startsWith("wfh_cancel")) {
    if (r.cancelRequest?.reason) rows.push(["เหตุผลที่ขอยกเลิก", r.cancelRequest.reason]);
    if (type === "wfh_cancel_pending") rows.push(["ขอยกเลิกโดย", askerText(r)]);
    if (type === "wfh_cancel_rejected") rows.push(["หมายเหตุจากฝ่ายบุคคล", r.cancelRequest?.note || "-"]);
    return rows;
  }
  if (type !== "wfh_returned" && type !== "wfh_approved") {
    rows.push(["สาเหตุ", wfhReasonText(r)]);
    rows.push(["ณ ที่อยู่", r.workAddress || "-"]);
  }
  if (type === "wfh_returned" && ctx.returnInfo) {
    rows.push(["ส่งกลับโดย", `${ctx.returnInfo.byName || "-"} (${STEP_LABELS[ctx.returnInfo.step] || "ผู้อนุมัติ"})`]);
    rows.push(["เหตุผลที่ส่งกลับ", ctx.returnInfo.reason || "-"]);
  }
  return rows;
}

export function buildWfhEmail(type, ctx) {
  const copy = COPY[type](ctx);
  const subject = `[HRMS] ${copy.subject}`;
  const rows = facts(type, ctx);
  const rowsHtml = rows
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5E6A7E;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:4px 0;color:#0D1B2A">${esc(v)}</td></tr>`)
    .join("");
  const introHtml = copy.intro.map((p) => `<p style="margin:0 0 12px;color:#0D1B2A">${esc(p)}</p>`).join("");

  const html = `<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:24px;background:#F8FAFD;font-family:Tahoma,'Leelawadee UI','Noto Sans Thai',Arial,sans-serif;font-size:15px;line-height:1.6">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #E2E8F0;border-radius:12px;padding:24px">
    <p style="margin:0 0 4px;color:#2486FF;font-weight:bold">9Expert HRMS · Work from home</p>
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
