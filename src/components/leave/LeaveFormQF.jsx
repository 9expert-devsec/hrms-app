/* eslint-disable @next/next/no-img-element */
/**
 * ใบแจ้งการลาป่วย ลากิจ และลาพักร้อน — paper form QF-HRD-001 REV.03 on the
 * off-site print system (components/print/*): one exact A4 sheet in pt,
 * Angsana New from the machine, typed-dot fill-ins, values shrunk to fit
 * (LeavePrintFit). Server-renderable (no hooks); `form` is
 * lib/leave/document.js leaveDocument().form. Used on the document page
 * (zoomed to its column) and on the print page (/dashboard/leave/[id]/print).
 *
 * Positions are the original's (leave_form_New_CI_REV.03, Excel export,
 * A4 595.32 × 841.92 pt), measured from its PDF: every y below is a text
 * BASELINE in pt from the top, every x a left edge in pt. Body 11.9 pt in a
 * 16-pt line box — in Chromium with Angsana New its baseline sits 10.5 pt
 * below the box top (BL). Dot runs follow the original's dotted cell borders.
 *
 * Fill-ins (round 44) are written ON their dotted line, like ink on paper:
 * the dots run unbroken end to end (S `overlay`) and the value's baseline is
 * lifted LIFT pt so Thai lower vowels clear the dots — measured in Angsana
 * New 11.9 pt in Chromium: ู reaches 2.48 pt below the baseline (ุ 2.17,
 * ฺ 1.65, ฐ/ญ 2.17, ฎ 2.40) and a dot's ink rises 0.75 pt above it, so
 * 2.48 + 0.75 = 3.23 pt touches; 3.5 pt leaves ≈ 0.27 pt clear.
 *
 * Box mapping (round 42; round 44 single-approver ruling):
 *   1. ความคิดเห็นหัวหน้างาน — the step-1 decider (approver 1 or 2), or
 *      "อนุมัติอัตโนมัติ — ไม่มีผู้บังคับบัญชา" for an auto-approve employee
 *   2. สำหรับผู้จัดการแผนก — the acknowledger, ticked only once acknowledged;
 *      with ONE approver, box 1's approval mirrored (form.ackMirrored —
 *      lib/leave/document.js singleApproverMirrorsBox2)
 *   สำหรับแผนกทรัพยากรบุคคล — the HR signer (+ "(อนุมัติตนเอง)")
 * A step not done yet stays blank, like an unfilled paper form.
 */
import { formatLeaveAmount } from "@/lib/leave/format";
import { dateKeyOf } from "@/lib/leave/countLeave";
import { DOT_FILL, pt, Box, Stops, L, Icon, S } from "../print/Segment";
import { PF_OVERLAY_CSS, PF_PAGE_CSS, PF_SEGMENT_CSS, PF_WATERMARK_CSS } from "../print/printCss";

const MONTHS_LONG = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** Baseline below the top of a 16-pt line box, Angsana New 11.9 pt. */
export const BL = 10.5;
export const BASE_PT = 11.9;

// "ขอ" rows: baseline, form category.
const TYPE_ROWS = [
  { y: 270.3, key: "sick", label: "ลาป่วย" },
  { y: 288.9, key: "personal", label: "ลากิจ" },
  { y: 307.5, key: "annual", label: "ลาพักร้อน" },
  { y: 326.1, key: "other", label: "อื่นๆ" },
];
// "ข้าพเจ้าได้ ☐ลาป่วย ☐ลากิจ ☐ลาพักร้อน ☐ลาอื่น ๆ": box x, label x.
const LAST_ROWS = [
  { key: "sick", box: 69.9, label: 82.3, text: "ลาป่วย" },
  { key: "personal", box: 113.7, label: 126.2, text: "ลากิจ" },
  { key: "annual", box: 150.8, label: 165.2, text: "ลาพักร้อน" },
  { key: "other", box: 205.4, label: 217.8, text: "ลาอื่น ๆ" },
];
// Stats table: column edges (x of each vertical rule) and row rules (y), from the original.
const COLS = [24.4, 82.3, 142.7, 192.4, 269.5];
const ROW_RULES = [653.3, 669.6, 685.9, 702.2, 719.3, 736.3];
const STAT_ROWS = [
  { key: "sick", label: "ลาป่วย", y: 681.2 },
  { key: "personal", label: "ลากิจ", y: 697.6 },
  { key: "annual", label: "ลาพักร้อน", y: 714.2 },
  { key: "other", label: "ลาอื่นๆ", y: 731.3 },
];
const STAT_HEADERS = ["ลามาแล้ว (ชั่วโมง/วัน)", "ลาครั้งนี้ (ชั่วโมง/วัน)", "รวมวันลาสะสม(ชั่วโมง/วัน)"];

const parts = (v) => {
  const k = dateKeyOf(v);
  if (!k) return null;
  const [y, m, d] = k.split("-").map(Number);
  return { y, m, d };
};
/** "30 พฤศจิกายน 2569" */
const longDate = (v) => {
  const p = parts(v);
  return p ? `${p.d} ${MONTHS_LONG[p.m - 1]} ${p.y + 543}` : "";
};
/** "8 ธ.ค. 2569" */
const shortDate = (v) => {
  const p = parts(v);
  return p ? `${p.d} ${MONTHS_SHORT[p.m - 1]} ${p.y + 543}` : "";
};
/** "30 / 11 / 2569" */
const slashDate = (v) => {
  const p = parts(v);
  return p ? `${p.d} / ${p.m} / ${p.y + 543}` : "";
};

function timeText(f) {
  if (f.unit === "half_day") return f.halfDayPeriod === "afternoon" ? "ครึ่งวันบ่าย" : "ครึ่งวันเช้า";
  if (f.unit === "hourly") return `${f.startTime || ""}–${f.endTime || ""}`;
  return "เต็มวัน";
}

/** One line of tab stops whose baseline is at page y `y`. */
export function Row({ y, children, ...rest }) {
  return (
    <div className="lf-line" style={{ top: pt(y - BL) }} {...rest}>
      <Stops base={0}>{children}</Stops>
    </div>
  );
}

/** Free text whose baseline is at page y `y`, left edge at x `x`. */
export const T = ({ x, y, children, className = "" }) => (
  <span className={`lf-at ${className}`} style={{ left: pt(x), top: pt(y - BL) }}>
    {children}
  </span>
);

/** "( name )": the name centred on the dots between the parentheses. */
export const NameRow = ({ y, from, to, name }) => (
  <Row y={y}>
    <L at={from} to={from + 4}>
      (
    </L>
    <S overlay at={from + 4} to={to - 4} base={BASE_PT} center>
      {name}
    </S>
    <L at={to - 4}>)</L>
  </Row>
);

/**
 * A signature ON its dotted line (from x `from` to `to`, baseline `y`): the
 * dots run unbroken under it; printSignatures prepares and places the image
 * (kind "leave": ≤ 110 × 28 pt — the off-site approvals' height).
 */
export const Sign = ({ y, from, to, src, testid }) => (
  <span className="lf-sig" style={{ left: pt(from), width: pt(to - from), top: pt(y - SIG_BASE) }} data-testid={testid}>
    {src ? <img src={src} alt="" className="lf-sig-img" data-sig="leave" /> : null}
    <span className="pf-sign-dots lf-sig-dots">{DOT_FILL}</span>
  </span>
);
/** Baseline of a signature holder's dots, below the holder's top. */
const SIG_BASE = 30.5;

export default function LeaveFormQF({ form: f, hoursPerDay = 8, testid = "leave-form" }) {
  const amt = (h, unit) => formatLeaveAmount(h, { unit, hoursPerDay });
  const stat = (h) => (h ? amt(h) : "–");
  const row = f.category;
  const reasonText = row === "other" ? `${f.typeName} — ${f.reason}` : f.reason;
  const s1 = f.step1;
  const s1Decided = !!s1 && !s1.auto && (s1.decision === "approved" || s1.decision === "returned");
  const hr = f.hr && (f.hr.decision === "approved" || f.hr.decision === "returned") ? f.hr : null;
  const stats = Object.fromEntries((f.stats || []).map((r) => [r.category, r]));
  const ll = f.lastLeave;

  return (
    <div className="pf-doc lf-doc" data-testid={testid} data-watermark={f.watermark || ""}>
      <article className="pf-sheet">
        {f.watermark && (
          <div className="pf-watermark" aria-hidden="true">
            {f.watermark}
          </div>
        )}
        <img src="/brand/logo-blue-ink.png" alt="9Expert" className="lf-logo" />
        <h1 className="lf-title" data-testid="lf-title">ใบแจ้งการลาป่วย ลากิจ และลาพักร้อน</h1>

        <Row y={157.2}>
          <L at={377.5} to={416.9}>
            วันที่แจ้งลา
          </L>
          <S overlay at={416.9} to={533.6} base={BASE_PT} center>
            {longDate(f.submittedAt)}
          </S>
        </Row>
        <Row y={178.7}>
          <L at={26.3} to={48.9}>
            <b>เรื่อง</b>
          </L>
          <S overlay at={48.9} to={296.7} base={BASE_PT}>
            {f.subject}
          </S>
        </Row>
        <Row y={199.1}>
          <L at={26.3} to={48.9}>
            <b>เรียน</b>
          </L>
          <S overlay at={48.9} to={296.7} base={BASE_PT}>
            {f.addressedTo}
          </S>
        </Row>
        <Row y={229.0}>
          <L at={49.7} to={82.7}>
            ข้าพเจ้า
          </L>
          <S overlay at={82.7} to={360.5} base={BASE_PT}>
            {f.employeeName}
          </S>
          <L at={362.0} to={395.0}>
            ตำแหน่ง
          </L>
          <S overlay at={395.0} to={533.6} base={BASE_PT}>
            {f.position}
          </S>
        </Row>
        <Row y={247.0}>
          <L at={26.3} to={48.9}>
            แผนก
          </L>
          <S overlay at={48.9} to={533.6} base={BASE_PT}>
            {f.department}
          </S>
        </Row>

        <T x={26.3} y={270.3}>
          ขอ
        </T>
        {TYPE_ROWS.map((r) => (
          <Row key={r.key} y={r.y} data-row={r.key} data-checked={row === r.key ? "1" : "0"} data-testid={`lf-type-${r.key}`}>
            <Icon at={60.6} to={84.3}>
              <Box checked={row === r.key} />
            </Icon>
            <L at={84.3} to={143.1}>
              {r.label}
            </L>
            <S overlay at={143.1} to={533.6} base={BASE_PT}>
              {row === r.key ? reasonText : ""}
            </S>
          </Row>
        ))}

        <Row y={349.9}>
          <L at={49.5} to={82.7}>
            ตั้งแต่วันที่
          </L>
          <S overlay at={82.7} to={192.5} base={BASE_PT} center>
            {shortDate(f.startDate)}
          </S>
          <L at={194.3} to={227.3}>
            ถึงวันที่
          </L>
          <S overlay at={227.3} to={308.4} base={BASE_PT} center>
            {shortDate(f.endDate)}
          </S>
          <L at={320.2} to={360.4}>
            ตั้งแต่เวลา
          </L>
          <S overlay at={360.4} to={416.0} base={BASE_PT} center>
            {timeText(f)}
          </S>
          <L at={418.1} to={443.9}>
            จำนวน
          </L>
          <S overlay at={443.9} to={498.3} base={BASE_PT} center>
            {amt(f.totalHours, f.unit)}
          </S>
          <L at={498.7}>ชั่วโมง/วัน</L>
        </Row>

        <Row y={376.0} data-testid="lf-last">
          <L at={26.3} to={LAST_ROWS[0].box}>
            ข้าพเจ้าได้
          </L>
          {LAST_ROWS.flatMap((r, i) => [
            <Icon key={`b${r.key}`} at={r.box} to={r.label}>
              <Box checked={ll?.category === r.key} />
            </Icon>,
            <L key={`l${r.key}`} at={r.label} to={LAST_ROWS[i + 1]?.box ?? 282.8}>
              {r.text}
            </L>,
          ])}
          <L at={282.8} to={360.4}>
            ครั้งล่าสุดตั้งแต่วันที่
          </L>
          <S overlay at={360.4} to={416.0} base={BASE_PT} center>
            {ll ? shortDate(ll.startDate) : ""}
          </S>
          <L at={418.1} to={443.9}>
            ถึงวันที่
          </L>
          <S overlay at={443.9} to={533.6} base={BASE_PT} center>
            {ll ? shortDate(ll.endDate) : ""}
          </S>
        </Row>
        <Row y={404.5}>
          <L at={26.3} to={48.9}>
            จำนวน
          </L>
          <S overlay at={48.9} to={143.8} base={BASE_PT} center>
            {ll ? amt(ll.totalHours, ll.unit) : ""}
          </S>
          <L at={144.7} to={297.6}>
            ชั่วโมง/วัน ระหว่างลาจะติดต่อข้าพเจ้าได้ที่
          </L>
          <S overlay at={297.6} to={533.6} base={BASE_PT}>
            {f.contact}
          </S>
        </Row>

        {/* Closing: ขอแสดงความนับถือ, the employee's signature and name */}
        <T x={449.6} y={435.2}>
          ขอแสดงความนับถือ
        </T>
        <T x={397.0} y={459.1}>
          ลงชื่อ
        </T>
        <Sign y={459.1} from={416.9} to={533.6} src={f.employeeSignature} testid="sig-employee" />
        <NameRow y={482.0} from={426.0} to={525.5} name={f.employeeName} />

        {/* Box 1 — ความคิดเห็นหัวหน้างาน (the step-1 decider) */}
        <div data-testid="box1">
          <T x={144.7} y={509.7}>
            1. ความคิดเห็นหัวหน้างาน
          </T>
          {s1?.auto ? (
            <T x={110} y={526.8} className="lf-auto">
              อนุมัติอัตโนมัติ — ไม่มีผู้บังคับบัญชา
            </T>
          ) : (
            <>
              <Row y={526.8}>
                <L at={131.2} to={152.3}>
                  คำสั่ง
                </L>
                <Icon at={152.3} to={164.8}>
                  <Box checked={s1Decided && s1.decision === "approved"} />
                </Icon>
                <L at={164.8} to={192.5}>
                  อนุมัติ
                </L>
                <Icon at={192.5} to={203.1}>
                  <Box checked={s1Decided && s1.decision === "returned"} />
                </Icon>
                <L at={203.1}>ไม่อนุมัติ</L>
              </Row>
              <Row y={544.2}>
                <L at={119.8} to={143.6}>
                  เหตุผล
                </L>
                <S overlay at={143.6} to={278.9} base={BASE_PT}>
                  {s1Decided ? s1.note : ""}
                </S>
              </Row>
              <T x={123.6} y={562.1}>
                ลงชื่อ
              </T>
              <Sign y={562.1} from={143.6} to={256.7} src={s1Decided ? s1.signature : ""} testid="sig-step1" />
              <NameRow y={580.4} from={144.7} to={253.8} name={s1Decided ? s1.name : ""} />
              <Row y={597.8}>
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

        {/* Box 2 — สำหรับผู้จัดการแผนก (the acknowledger, once acknowledged) */}
        <div data-testid="box2" data-mirrored={f.ackMirrored ? "1" : "0"}>
          <T x={418.1} y={509.7}>
            2. สำหรับผู้จัดการแผนก
          </T>
          {!s1?.auto && (
            <>
              <Row y={526.8} data-checked={f.ack ? "1" : "0"}>
                <Icon at={428.7} to={445.4}>
                  <Box checked={!!f.ack} />
                </Icon>
                <L at={445.4}>รับทราบ</L>
              </Row>
              <T x={397.0} y={544.2}>
                ลงชื่อ
              </T>
              <Sign y={544.2} from={416.9} to={547.8} src={f.ack?.signature || ""} testid="sig-ack" />
              <NameRow y={562.5} from={424.1} to={527.5} name={f.ack?.name || ""} />
              <Row y={579.9}>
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

        <div className="lf-rule" data-testid="lf-rule" />

        {/* สำหรับแผนกทรัพยากรบุคคล: stats (left) and the HR signer (right) */}
        <span className="lf-hr-title" data-testid="lf-hr-title">
          สำหรับแผนกทรัพยากรบุคคล
        </span>
        <T x={26.3} y={648.6} className="lf-b">
          สถิติการลาในปีงบประมาณนี้
        </T>
        <div className="lf-table" data-testid="form-stats">
          {ROW_RULES.map((y) => (
            <span key={`h${y}`} className="lf-hline" style={{ top: pt(y), left: pt(COLS[0]), width: pt(COLS[COLS.length - 1] + 0.8 - COLS[0]) }} />
          ))}
          {COLS.map((x) => (
            <span key={`v${x}`} className="lf-vline" style={{ left: pt(x), top: pt(ROW_RULES[0]), height: pt(ROW_RULES[ROW_RULES.length - 1] + 0.84 - ROW_RULES[0]) }} />
          ))}
          <T x={26.3} y={664.9} className="lf-b">
            ประเภทลา
          </T>
          {STAT_HEADERS.map((h, i) => (
            <span key={h} className="lf-cell lf-th" style={{ left: pt(COLS[i + 1] + 0.8), width: pt(COLS[i + 2] - COLS[i + 1] - 0.8), top: pt(664.1 - TH_BL) }}>
              {h}
            </span>
          ))}
          {STAT_ROWS.map((r) => (
            <div key={r.key} data-category={r.key}>
              <T x={26.3} y={r.y}>
                {r.label}
              </T>
              {["before", "now", "total"].map((k, i) => (
                <span key={k} className="lf-cell" style={{ left: pt(COLS[i + 1] + 0.8), width: pt(COLS[i + 2] - COLS[i + 1] - 0.8), top: pt(r.y - BL) }}>
                  {stat(stats[r.key]?.[k])}
                </span>
              ))}
            </div>
          ))}
        </div>

        <div data-testid="box-hr">
          <Row y={665.0}>
            <Icon at={446.5} to={459.0}>
              <Box checked={hr?.decision === "approved"} />
            </Icon>
            <L at={459.0} to={486.7}>
              อนุมัติ
            </L>
            <Icon at={486.7} to={497.3}>
              <Box checked={hr?.decision === "returned"} />
            </Icon>
            <L at={497.3}>ไม่อนุมัติ</L>
          </Row>
          <Row y={681.2}>
            <L at={393.2} to={416.9}>
              เหตุผล
            </L>
            <S overlay at={416.9} to={547.8} base={BASE_PT}>
              {hr ? hr.note : ""}
            </S>
          </Row>
          <T x={397.0} y={697.6}>
            ลงชื่อ
          </T>
          <Sign y={697.6} from={416.9} to={547.8} src={hr?.signature || ""} testid="sig-hr" />
          <NameRow y={714.2} from={425.0} to={526.6} name={hr?.name || ""} />
          {hr?.selfApproved && (
            <span className="lf-at lf-self" style={{ left: pt(528.5), top: pt(714.2 - SELF_BL) }}>
              (อนุมัติตนเอง)
            </span>
          )}
          <T x={435.2} y={731.3}>
            แผนกทรัพยากรบุคคล
          </T>
          <Row y={748.3}>
            <L at={418.1} to={433.2}>
              วันที่
            </L>
            <S overlay at={433.2} to={524.1} base={BASE_PT} center>
              {hr ? slashDate(hr.at) : ""}
            </S>
          </Row>
        </div>

        {/* หมายเหตุ (verbatim from the paper form, its line breaks) */}
        <span className="lf-at lf-b lf-u" style={{ left: pt(50.4), top: pt(774.6 - BL) }}>
          หมายเหตุ
        </span>
        <span className="lf-note" style={{ left: pt(84.0), top: pt(774.2 - NOTE_BL) }}>
          : -การลาจะมีผลสมบูรณ์ก็ต่อเมื่อใบแจ้งการลาได้รับการอนุมัติจากแผนกทรัพยากรบุคคลเรียบร้อยแล้วเท่านั้น
        </span>
        <span className="lf-note" style={{ left: pt(85.7), top: pt(789.0 - NOTE_BL) }}>
          -หลังจากได้รับอนุมัติการลาทุกกรณี พนักงานจะต้องบันทึกข้อมูลใน Calendar และ Portal ขององค์กรด้วยตนเองก่อนการลา
        </span>
        <span className="lf-note" style={{ left: pt(89.1), top: pt(801.6 - NOTE_BL) }}>
          ( ยกเว้นการลาที่เกิดขึ้นแบบฉุกเฉินให้บันทึกข้อมูลย้อนหลังได้ )
        </span>

        <span className="lf-docno" data-testid="lf-docno">
          QF-HRD-001 REV.03
        </span>
      </article>
    </div>
  );
}

/** Baselines below the top of their line boxes (Chromium, Angsana New), for the other sizes. */
const TH_BL = 7.5; // 8.5 pt bold in an 11-pt box
export const NOTE_BL = 9; // 10.2 pt bold in a 14-pt box
export const SELF_BL = 7.9; // 9 pt in a 12-pt box
/** Fill-in values sit this far above their dots' baseline (see the header). */
const LIFT = 3.5;

/**
 * The leave form's CSS: the shared print system (components/print/printCss.js)
 * plus the form's own measurements. Exact A4 sheet, @page margin 0. In print
 * only the sheet shows (the print page has no shell); colours print exactly.
 */
export const LEAVE_PRINT_CSS = `
${PF_PAGE_CSS}${PF_SEGMENT_CSS}${PF_OVERLAY_CSS}${PF_WATERMARK_CSS}@font-face { font-family: "PF Cordia"; src: local("Cordia New"), local("CordiaNew"); font-weight: 400; font-style: normal; }
.lf-doc { --lh: 16pt; --pf-lift: ${LIFT}pt; font-size: 11.9pt; }
.lf-doc h1, .lf-doc td, .lf-doc th { font-family: inherit; }
.lf-doc b, .lf-b { font-weight: 700; }
.lf-u { text-decoration: underline; text-underline-offset: 1.5pt; text-decoration-thickness: 0.4pt; }
.lf-line { position: absolute; left: 0; width: 595.28pt; }
.lf-at { position: absolute; white-space: nowrap; line-height: var(--lh); }
.lf-logo { position: absolute; left: 226.3pt; top: 44.2pt; width: 140.4pt; height: 47.5pt; object-fit: contain; }
.lf-title { position: absolute; left: 183.9pt; width: 240.7pt; top: 91.85pt; margin: 0; text-align: center; font-size: 23.8pt; font-weight: 700; line-height: 28pt; white-space: nowrap; }
.lf-auto { font-weight: 700; }
.lf-sig { position: absolute; height: 36pt; }
.lf-sig-dots { position: absolute; z-index: 1; left: 0; right: 0; top: 20pt; height: var(--lh); line-height: var(--lh); }
/* Fallback placement; printSignatures (kind "leave") crops, sizes and sets the ink on the dots' baseline. */
.lf-sig-img { position: absolute; left: 0; right: 0; margin: 0 auto; bottom: 5.5pt; max-height: 28pt; max-width: 110pt; }
/* A filled bar, not a border: Chromium rounds border widths to whole device pixels (1.68 pt → 1.5 pt). */
.lf-rule { position: absolute; left: 24.7pt; width: 559.1pt; top: 611.6pt; height: 1.68pt; background: #000; }
.lf-hr-title { position: absolute; left: 26.4pt; top: 616.05pt; font-size: 14.4pt; font-weight: 700; line-height: 18pt; white-space: nowrap; text-decoration: underline; text-underline-offset: 1.2pt; text-decoration-thickness: 0.36pt; }
.lf-hline { position: absolute; height: 0; border-top: 0.84pt solid #000; }
.lf-vline { position: absolute; width: 0; border-left: 0.8pt solid #000; }
.lf-cell { position: absolute; text-align: center; white-space: nowrap; line-height: var(--lh); }
.lf-th { font-size: 8.5pt; font-weight: 700; line-height: 11pt; }
.lf-note { position: absolute; font-size: 10.2pt; font-weight: 700; line-height: 14pt; white-space: nowrap; }
.lf-self { font-size: 9pt; line-height: 12pt; }
.lf-docno { position: absolute; right: 9.3pt; top: 815.3pt; font-family: "PF Cordia", "Cordia New", "CordiaUPC", "PF Angsana", "Angsana New", serif; font-size: 11.9pt; line-height: 16pt; white-space: nowrap; }
@media print {
  html, body { background: #fff !important; margin: 0 !important; }
  .pf-screen { background: #fff; padding: 0; min-height: 0; }
  .pf-sheet { margin: 0; box-shadow: none; break-after: auto; page-break-after: auto; }
  .no-print, button[aria-label="Back to top"] { display: none !important; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;
