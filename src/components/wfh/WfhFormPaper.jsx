/* eslint-disable @next/next/no-img-element */
/**
 * แบบฟอร์มขออนุญาตปฏิบัติงานแบบ Work From Home (WFH) — round 48. One A4
 * sheet in pt on the shared print system (components/print/*): Angsana New
 * from the machine, values written ON unbroken dotted lines (overlay mode,
 * round 44), signatures in their stored colour (printSignatures, kind
 * "leave"), the shared watermark. Server-renderable; `form` is
 * lib/wfh/document.js wfhDocument().form. Used on the document page (zoomed
 * to its column) and the print page (/dashboard/wfh/[id]/print).
 *
 * The sheet carries the leave form's classes (lf-doc …) so it shares its CSS
 * (LEAVE_PRINT_CSS: 11.9-pt body in a 16-pt line box, the lift, signatures,
 * rule, print rules) and its fitting (LeavePrintFit looks for .lf-doc); the
 * WFH-only rules are WFH_PRINT_CSS below.
 *
 * Positions: the original (WFH_form_New_CI__REV.01, Excel export, A4
 * 595.32 × 841.92 pt); the table gives each text line's TOP, and the rows
 * here take baselines: baseline = top + 10.9 (Angsana 11.9 pt, as measured
 * for QF-HRD-001 in round 43).
 *
 * Box mapping (the leave form's): box 1 the step-1 decider, or
 * "อนุมัติอัตโนมัติ — ไม่มีผู้บังคับบัญชา"; box 2 "รับทราบ" — the
 * acknowledger, or box 1 mirrored for a single approver (form.ackMirrored);
 * the HR box the HR signer.
 */
import { formatLeaveAmount } from "@/lib/leave/format";
import { dateKeyOf } from "@/lib/leave/countLeave";
import { WFH_REASON_LABELS } from "@/lib/wfh/rules";
import { pt, Box, L, Icon, S } from "../print/Segment";
import { BASE_PT, LEAVE_PRINT_CSS, NOTE_BL, NameRow, Row, SELF_BL, Sign, T } from "../leave/LeaveFormQF";

const MONTHS_LONG = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** A text line's top (the measurement table) → its baseline. */
const b = (top) => +(top + 10.9).toFixed(2);
/** The same for the 10.2-pt notes. */
const b10 = (top) => +(top + 9.34).toFixed(2);

const parts = (v) => {
  const k = dateKeyOf(v);
  if (!k) return null;
  const [y, m, d] = k.split("-").map(Number);
  return { y, m, d };
};
/** "10 ธันวาคม 2569" */
const longDate = (v) => {
  const p = parts(v);
  return p ? `${p.d} ${MONTHS_LONG[p.m - 1]} ${p.y + 543}` : "";
};
/** "8 ธ.ค. 2569" */
const shortDate = (v) => {
  const p = parts(v);
  return p ? `${p.d} ${MONTHS_SHORT[p.m - 1]} ${p.y + 543}` : "";
};
/** "10 / 12 / 2569" */
const slashDate = (v) => {
  const p = parts(v);
  return p ? `${p.d} / ${p.m} / ${p.y + 543}` : "";
};

/**
 * "รวมเป็น … วัน": whole days → the number ("2"); half day → "ครึ่งวัน (เช้า)";
 * a time range → "3 ชม. (13:00–16:00)". The printed "วัน" stays.
 */
export function wfhAmountText(f, hoursPerDay = 8) {
  if (f.unit === "half_day") return `ครึ่งวัน (${f.halfDayPeriod === "afternoon" ? "บ่าย" : "เช้า"})`;
  if (f.unit === "hourly") return `${formatLeaveAmount(f.totalHours, { unit: "hourly", hoursPerDay })} (${f.startTime || ""}–${f.endTime || ""})`;
  const days = (Number(f.totalHours) || 0) / hoursPerDay;
  return Number.isInteger(days) ? String(days) : formatLeaveAmount(f.totalHours, { hoursPerDay }).replace(/ วัน$/, "");
}

// สาเหตุเนื่องจาก rows: text-line top, reason type, where the label ends (the dots start).
const REASON_ROWS = [
  { top: 299.6, type: "sick", to: 222 },
  { top: 318.2, type: "still_ill", to: 196 },
  { top: 336.8, type: "other", to: 126 },
];
const label = (t) => WFH_REASON_LABELS[t].replace(/…$/, "");

export default function WfhFormPaper({ form: f, hoursPerDay = 8, testid = "wfh-form-paper" }) {
  const s1 = f.step1;
  const s1Decided = !!s1 && !s1.auto && (s1.decision === "approved" || s1.decision === "returned");
  const hr = f.hr && (f.hr.decision === "approved" || f.hr.decision === "returned") ? f.hr : null;
  const oneDay = f.unit !== "full_day";

  return (
    <div className="pf-doc lf-doc wf-doc" data-testid={testid} data-watermark={f.watermark || ""}>
      <article className="pf-sheet">
        {f.watermark && (
          <div className="pf-watermark" aria-hidden="true">
            {f.watermark}
          </div>
        )}
        <img src="/brand/logo-blue-ink.png" alt="9Expert" className="wf-logo" />
        <h1 className="wf-title" data-testid="wf-title">แบบฟอร์มขออนุญาตปฏิบัติงาน แบบ Work From Home (WFH)</h1>

        <Row y={b(145.1)}>
          <L at={399.8} to={420.5}>
            วันที่
          </L>
          <S overlay at={420.5} to={548} base={BASE_PT} center>
            {longDate(f.submittedAt)}
          </S>
        </Row>
        <T x={26.3} y={b(166.6)} className="lf-b">
          เรื่อง
        </T>
        <T x={52.0} y={b(166.6)}>
          {f.subject}
        </T>
        <Row y={b(187.4)}>
          <L at={26.3} to={50.5}>
            <b>เรียน</b>
          </L>
          <S overlay at={50.5} to={296.7} base={BASE_PT}>
            {f.addressedTo}
          </S>
        </Row>
        <Row y={b(216.8)}>
          <L at={26.3} to={58.5}>
            ข้าพเจ้า
          </L>
          <S overlay at={58.5} to={226.5} base={BASE_PT}>
            {f.employeeName}
          </S>
          <L at={228.9} to={259.5}>
            ตำแหน่ง
          </L>
          <S overlay at={259.5} to={394.0} base={BASE_PT}>
            {f.position}
          </S>
          <L at={396.1} to={418.5}>
            แผนก
          </L>
          <S overlay at={418.5} to={548} base={BASE_PT}>
            {f.department}
          </S>
        </Row>
        <Row y={b(239.0)}>
          <L at={26.3} to={203.5}>
            มีความประสงค์ขออนุญาตปฏิบัติงานแบบ WFH ณ ที่อยู่
          </L>
          <S overlay at={203.5} to={548} base={BASE_PT}>
            {f.workAddress}
          </S>
        </Row>
        <Row y={b(262.3)}>
          <L at={26.3} to={66.5}>
            ตั้งแต่วันที่
          </L>
          <S overlay at={66.5} to={196.5} base={BASE_PT} center>
            {shortDate(f.startDate)}
          </S>
          <L at={198.8} to={229.5}>
            ถึงวันที่
          </L>
          <S overlay at={229.5} to={319.5} base={BASE_PT} center>
            {shortDate(oneDay ? f.startDate : f.endDate)}
          </S>
          <L at={321.9} to={350.5}>
            รวมเป็น
          </L>
          <S overlay at={350.5} to={394.0} base={BASE_PT} center>
            {wfhAmountText(f, hoursPerDay)}
          </S>
          <L at={396.1}>วัน</L>
        </Row>

        <T x={26.3} y={b(280.0)}>
          สาเหตุเนื่องจาก
        </T>
        {REASON_ROWS.map((r) => (
          <Row key={r.type} y={b(r.top)} data-row={r.type} data-checked={f.reasonType === r.type ? "1" : "0"} data-testid={`wf-reason-${r.type}`}>
            <Icon at={60.6} to={84.3}>
              <Box checked={f.reasonType === r.type} />
            </Icon>
            <L at={84.3} to={r.to}>
              {label(r.type)}
            </L>
            <S overlay at={r.to} to={355} base={BASE_PT}>
              {f.reasonType === r.type ? f.reasonDetail : ""}
            </S>
          </Row>
        ))}

        <T x={49.7} y={b(365.1)}>
          โดยรูปแบบของการติดต่อสื่อสาร ประสานงาน รายงานความสำเร็จ หรือความคืบหน้าต่อผู้บังคับบัญชา ดังนี้
        </T>
        <Row y={b(382.8)} data-testid="wf-contact-phone">
          <L at={49.7} to={138.5}>
            1. ทางโทรศัพท์ หมายเลข
          </L>
          <S overlay at={138.5} to={296.5} base={BASE_PT}>
            {f.contactPhone}
          </S>
          <L at={298.5}>หรือ</L>
        </Row>
        <Row y={b(401.1)} data-testid="wf-contact-line">
          <L at={49.7} to={78.5}>
            2. Line
          </L>
          <S overlay at={78.5} to={296.5} base={BASE_PT}>
            {f.contactLine}
          </S>
          <L at={298.5}>หรือ</L>
        </Row>
        <Row y={b(419.3)} data-testid="wf-contact-other">
          <L at={49.7} to={122.5}>
            3. ช่องทางอื่นๆ ระบุ
          </L>
          <S overlay at={122.5} to={548} base={BASE_PT}>
            {f.contactOther}
          </S>
        </Row>

        {/* Closing: จึงเรียนมา…, the requester's signature and name */}
        <T x={418.7} y={b(450.1)}>
          จึงเรียนมาเพื่อโปรดพิจารณาอนุญาต
        </T>
        <T x={395.1} y={b(474.0)}>
          ลงชื่อ
        </T>
        <Sign y={b(474.0)} from={416.9} to={533.6} src={f.employeeSignature} testid="sig-employee" />
        <NameRow y={b(496.9)} from={426.0} to={525.5} name={f.employeeName} />

        {/* Box 1 — ความคิดเห็นหัวหน้างาน (the step-1 decider) */}
        <div data-testid="box1">
          <T x={144.6} y={b(524.7)}>
            1. ความคิดเห็นหัวหน้างาน
          </T>
          {s1?.auto ? (
            <T x={104.5} y={b(541.7)} className="lf-auto">
              อนุมัติอัตโนมัติ — ไม่มีผู้บังคับบัญชา
            </T>
          ) : (
            <>
              <Row y={b(541.7)}>
                <L at={104.5} to={125.6}>
                  คำสั่ง
                </L>
                <Icon at={125.6} to={138.1}>
                  <Box checked={s1Decided && s1.decision === "approved"} />
                </Icon>
                <L at={138.1} to={165.8}>
                  อนุมัติ
                </L>
                <Icon at={165.8} to={176.4}>
                  <Box checked={s1Decided && s1.decision === "returned"} />
                </Icon>
                <L at={176.4}>ไม่อนุมัติ</L>
              </Row>
              <Row y={b(559.1)}>
                <L at={119.8} to={142.6}>
                  เหตุผล
                </L>
                <S overlay at={142.6} to={269.4} base={BASE_PT}>
                  {s1Decided ? s1.note : ""}
                </S>
              </Row>
              <T x={121.7} y={b(577.0)}>
                ลงชื่อ
              </T>
              <Sign y={b(577.0)} from={143.6} to={256.7} src={s1Decided ? s1.signature : ""} testid="sig-step1" />
              <NameRow y={b(595.4)} from={144.6} to={253.8} name={s1Decided ? s1.name : ""} />
              <Row y={b(612.8)}>
                <L at={126.4} to={144.7}>
                  วันที่
                </L>
                <S overlay at={144.7} to={251.0} base={BASE_PT} center>
                  {s1Decided ? slashDate(s1.at) : ""}
                </S>
              </Row>
            </>
          )}
        </div>

        {/* Box 2 — สำหรับผู้จัดการแผนก (the acknowledger; a single approver: box 1 mirrored) */}
        <div data-testid="box2" data-mirrored={f.ackMirrored ? "1" : "0"}>
          <T x={418.1} y={b(524.7)}>
            2. สำหรับผู้จัดการแผนก
          </T>
          {!s1?.auto && (
            <>
              <Row y={b(541.7)} data-checked={f.ack ? "1" : "0"}>
                <Icon at={428.7} to={445.4}>
                  <Box checked={!!f.ack} />
                </Icon>
                <L at={445.4}>รับทราบ</L>
              </Row>
              <T x={395.1} y={b(559.1)}>
                ลงชื่อ
              </T>
              <Sign y={b(559.1)} from={415.3} to={534.4} src={f.ack?.signature || ""} testid="sig-ack" />
              <NameRow y={b(577.5)} from={424.1} to={527.5} name={f.ack?.name || ""} />
              <Row y={b(594.9)}>
                <L at={396.1} to={415.1}>
                  วันที่
                </L>
                <S overlay at={415.1} to={517.5} base={BASE_PT} center>
                  {f.ack ? slashDate(f.ack.at) : ""}
                </S>
              </Row>
            </>
          )}
        </div>

        <div className="lf-rule wf-rule" data-testid="lf-rule" />

        {/* แผนกทรัพยากรบุคคล: the HR signer */}
        <div data-testid="box-hr">
          <Row y={b(655.1)}>
            <Icon at={415.8} to={428.3}>
              <Box checked={hr?.decision === "approved"} />
            </Icon>
            <L at={428.3} to={456.0}>
              อนุมัติ
            </L>
            <Icon at={456.0} to={466.6}>
              <Box checked={hr?.decision === "returned"} />
            </Icon>
            <L at={466.6}>ไม่อนุมัติ</L>
          </Row>
          <Row y={b(671.4)}>
            <L at={393.2} to={415.3}>
              เหตุผล
            </L>
            <S overlay at={415.3} to={534.4} base={BASE_PT}>
              {hr ? hr.note : ""}
            </S>
          </Row>
          <T x={395.1} y={b(687.7)}>
            ลงชื่อ
          </T>
          <Sign y={b(687.7)} from={415.3} to={534.4} src={hr?.signature || ""} testid="sig-hr" />
          <NameRow y={b(704.4)} from={425.0} to={526.6} name={hr?.name || ""} />
          {hr?.selfApproved && (
            <span className="lf-at lf-self" style={{ left: pt(528.5), top: pt(b(704.4) - SELF_BL) }}>
              (อนุมัติตนเอง)
            </span>
          )}
          <T x={396.1} y={b(721.4)}>
            แผนกทรัพยากรบุคคล
          </T>
          <Row y={b(738.4)} data-testid="wf-hr-date">
            <L at={418.1} to={437.0}>
              วันที่
            </L>
            <S overlay at={437.0} to={524.1} base={BASE_PT} center>
              {hr ? slashDate(hr.at) : ""}
            </S>
          </Row>
        </div>

        {/* หมายเหตุ — red on the paper, verbatim */}
        <T x={50.4} y={b(765.1)} className="wf-note wf-note-1">
          หมายเหตุ: -การขออนุญาตจะมีผลสมบูรณ์ก็ต่อเมื่อแบบฟอร์มการขออนุญาตได้รับการอนุมัติจากแผนกทรัพยากรบุคคลเรียบร้อยแล้วเท่านั้น
        </T>
        <span className="lf-note wf-note" style={{ left: pt(84.0), top: pt(b10(781.0) - NOTE_BL) }}>
          -การปฏิบัติงานแบบ WFH ต้องปฏิบัติงานเสมือนทำงานอยู่ภายในบริษัทอย่างเคร่งครัด
        </span>
        <span className="lf-note wf-note" style={{ left: pt(84.0), top: pt(b10(793.6) - NOTE_BL) }}>
          -หากพนักงานไม่สามารถทำงานแบบ WFH ได้เต็มประสิทธิภาพ ผู้บังคับบัญชาสามารถแจ้งยกเลิกกับแผนกทรัพยากรบุคคลได้
        </span>
      </article>
    </div>
  );
}

/**
 * The WFH form's CSS: the leave form's (the shared print system + the lf-*
 * rows, signatures, rule and print rules) plus the WFH positions and the red
 * notes. No document-number footer on this form.
 */
export const WFH_PRINT_CSS = `${LEAVE_PRINT_CSS}
.wf-logo { position: absolute; left: 216.1pt; top: 47.1pt; width: 123.8pt; height: 42.3pt; object-fit: contain; }
.wf-title { position: absolute; left: 95.4pt; width: 418.4pt; top: 90.65pt; margin: 0; text-align: center; font-size: 23.8pt; font-weight: 700; line-height: 28pt; white-space: nowrap; }
.wf-rule { top: 637.5pt; left: 24.7pt; width: 559.1pt; }
.wf-note { color: #FF0000; font-weight: 700; }
.wf-note-1 { font-size: 11.9pt; }
`;
