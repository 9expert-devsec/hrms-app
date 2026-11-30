/**
 * CSS shared by the printable forms (off-site OffsitePrintForm, leave
 * LeaveFormQF). Each form's own CSS interpolates these blocks; they are
 * verbatim the off-site form's original rules, so the off-site output is
 * unchanged.
 *
 *   PF_PAGE_CSS     the font (Angsana New from the machine through local();
 *                   never bundled or served), A4 @page with margin 0, the
 *                   screen backdrop / toolbar / font-missing note, .pf-doc
 *                   typography, the pt sheet and the phone zoom (--pf-fit).
 *   PF_SEGMENT_CSS  tab-stop rows, labels, boxes and the typed-dot fill-in
 *                   segments (components/print/Segment.jsx) with their
 *                   shrink/wrap states (components/print/fit.js).
 */

export const PF_PAGE_CSS = `@font-face { font-family: "PF Angsana"; src: local("Angsana New"), local("AngsanaNew"); font-weight: 400; font-style: normal; }
@font-face { font-family: "PF Angsana"; src: local("Angsana New Bold"), local("AngsanaNew-Bold"); font-weight: 700; font-style: normal; }
@page { size: A4 portrait; margin: 0; }
.pf-screen { background: #D1D5DB; min-height: 100dvh; padding: 16px 0 40px; }
.pf-toolbar { width: 595.28pt; max-width: calc(100vw - 32px); margin: 0 auto 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 14px; }
.pf-font-note { width: 595.28pt; max-width: calc(100vw - 32px); margin: 0 auto 12px; padding: 8px 12px; border-radius: 8px; background: #FEF3C7; color: #92400E; font-size: 13px; }
.pf-doc {
  --lh: 18.92pt;
  font-family: "PF Angsana", "Angsana New", "AngsanaUPC", "Sarabun", serif;
  color: #000; font-size: 14pt; line-height: var(--lh); font-weight: 400;
}
.pf-sheet { position: relative; width: 595.28pt; height: 841.89pt; margin: 0 auto 12px; background: #fff; overflow: hidden; box-shadow: 0 4px 24px rgba(13,27,42,.18); }
/* Phones: the preview is scaled to the screen width (PrintFit sets --pf-fit after measuring); print is always 100 %. */
@media screen { .pf-doc { zoom: var(--pf-fit, 1); } }
`;

/** The diagonal status watermark (ยกเลิกแล้ว / ยังไม่อนุมัติ / ขอยกเลิก) on a .pf-sheet. */
export const PF_WATERMARK_CSS = `.pf-watermark { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; font-size: 72pt; font-weight: 700; color: rgba(220, 38, 38, 0.13); transform: rotate(-32deg); white-space: nowrap; z-index: 5; }
`;

export const PF_SEGMENT_CSS = `.pf-b { font-weight: 700; }
.pf-line { margin: 0; line-height: var(--lh); }
.pf-row { display: flex; height: var(--lh); white-space: nowrap; }
.pf-row.pf-wrapped { height: auto; align-items: flex-start; }
.pf-l { flex: none; min-width: 0; white-space: pre; }
.pf-icon { flex: none; min-width: 0; height: var(--lh); }
.pf-box { display: block; margin: 2.55pt 0 0 1.2pt; }
.pf-radio { display: block; margin: 1.6pt 0 0 -0.1pt; }
.pf-seg { display: flex; min-width: 0; height: var(--lh); overflow: hidden; white-space: nowrap; }
.pf-val { flex: none; padding: 0 3pt; }
.pf-dots, .pf-ruled-dots, .pf-sign-dots, .pf-sig-dots { overflow: hidden; white-space: nowrap; }
.pf-dots { flex: 1 1 0; min-width: 0; align-self: flex-end; height: var(--lh); }
/* Centred value: the left run hugs the value's 3-pt gap, the right run starts after it. */
.pf-dots-l { text-align: right; }
.pf-seg.pf-wrapped { height: auto; overflow: visible; white-space: normal; }
.pf-seg.pf-wrapped .pf-val { flex: 0 1 auto; min-width: 0; }
`;

/**
 * Opt-in (S `overlay`, leave form only — the off-site form does not include
 * it): the value is written ON an unbroken dot run, no mask, its baseline
 * lifted by --pf-lift so lower vowels and descenders clear the dots. The
 * segment does not clip, so tone marks above the lifted line are not cut.
 */
export const PF_OVERLAY_CSS = `.pf-seg-over { position: relative; overflow: visible; }
.pf-over { position: absolute; left: 0; right: 0; top: calc(-1 * var(--pf-lift, 0pt)); height: var(--lh); padding: 0 3pt; white-space: nowrap; }
.pf-over-c { text-align: center; }
`;
