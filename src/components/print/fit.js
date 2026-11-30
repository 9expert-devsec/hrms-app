/**
 * Client-side fitting shared by the printable forms (off-site PrintFit, leave
 * LeavePrintFit), moved verbatim from the off-site PrintFit. Every function
 * works on `root` (default: the whole document).
 *
 *   shrinkValues  every [data-fit] value that does not fit its dots shrinks
 *                 in 0.25-pt steps down to 11 pt (or `minPt`); only below
 *                 that may it wrap (data-fit-pt / data-fit-wrapped report it);
 *                 an opt-in overlay value (data-fit="over") never wraps
 *   trimLeaders   typed-period leaders trimmed to the whole dots that fit
 *   fitPreview    the on-screen zoom (--pf-fit) so a sheet fits the width
 *   hasAngsana    does Angsana New actually render here?
 */

const MIN_PT = 11;
const STEP_PT = 0.25;
const PX_PER_PT = 96 / 72;
const PROBE_DOTS = 40;
const SHEET_PX = 595.28 * PX_PER_PT; // one A4 sheet at 100 %
const FIT_GUTTER_PX = 16;

/**
 * Phones: scale the ON-SCREEN preview so a sheet fits the screen width
 * (--pf-fit → `zoom` under @media screen in PF_PAGE_CSS; print stays at 100 %).
 * Runs only after the form is measured and print-ready; it scales every sheet,
 * however many continuation sheets there are. A mobile browser
 * widens the layout viewport to fit an overflowing page, so the device width
 * (screen.width) bounds it too. `target` carries the variable (the document
 * root by default); `availPx` overrides the width to fit (a page column).
 */
export function fitPreview(target = document.documentElement, availPx = null) {
  const avail = availPx ?? Math.min(window.innerWidth, window.screen?.width || window.innerWidth) - FIT_GUTTER_PX;
  const scale = Math.min(1, avail / SHEET_PX);
  target.style.setProperty("--pf-fit", String(+scale.toFixed(4)));
}

/**
 * Leaders are typed periods rendered long and clipped; trim each to the whole
 * periods that fit its width so no dot is cut at the end.
 */
export function trimLeaders(root = document) {
  for (const el of root.querySelectorAll(".pf-dots, .pf-ruled-dots, .pf-sign-dots, .pf-sig-dots")) {
    el.textContent = ".".repeat(PROBE_DOTS);
    const range = document.createRange();
    range.selectNodeContents(el);
    const advance = range.getBoundingClientRect().width / PROBE_DOTS;
    const width = el.getBoundingClientRect().width;
    el.textContent = advance > 0 ? ".".repeat(Math.floor((width + 0.01) / advance)) : "";
  }
}

/**
 * The print form must never drop text (ruling OS-6). Every value that does
 * not fit its segment is shrunk in 0.25-pt steps down to `minPt`; only below
 * that may it wrap (a single-line field gets a second line, a block field
 * more lines). Shrunk / wrapped elements carry data-fit-pt / data-fit-wrapped
 * so tests can report them.
 */
export function shrinkValues(root = document, { minPt = MIN_PT } = {}) {
  for (const el of root.querySelectorAll("[data-fit]")) {
    if (el.dataset.fit === "over") {
      shrinkOverlay(el, minPt);
      continue;
    }
    const block = el.dataset.fit === "block";
    const box = block ? el.querySelector(".pf-ruled-text") : el;
    // Only the value shrinks (an inline span), so the line keeps its baseline.
    const text = el.querySelector(block ? ".pf-rv" : ".pf-vt");
    if (!box || !text) continue;
    const base = parseFloat(el.dataset.basePt || "14");
    text.style.fontSize = "";
    el.classList.remove("pf-wrapped");
    delete el.dataset.fitPt;
    delete el.dataset.fitWrapped;
    const overflowing = () => (block ? box.scrollHeight > el.clientHeight + 0.5 : el.scrollWidth > el.clientWidth + 0.5);
    let size = base;
    const floor = Math.min(minPt, base);
    while (overflowing() && size > floor) {
      size = Math.max(floor, size - STEP_PT);
      text.style.fontSize = `${size}pt`;
    }
    if (size < base) el.dataset.fitPt = String(size);
    if (overflowing()) {
      el.classList.add("pf-wrapped");
      el.dataset.fitWrapped = "1";
      el.closest(".pf-row")?.classList.add("pf-wrapped");
    }
  }
}

/**
 * An overlay value (S `overlay`, data-fit="over" — the leave form only; the
 * off-site form has none, so its path above is unchanged) is written on its
 * dots and must neither wrap nor run past the segment: it shrinks in 0.25-pt
 * steps to `minPt`, and past that keeps shrinking until it fits
 * (data-fit-tight). Measured at zoom 1 (the caller resets --pf-fit first).
 */
function shrinkOverlay(el, minPt) {
  const box = el.querySelector(".pf-over");
  const text = box?.querySelector(".pf-vt");
  delete el.dataset.fitPt;
  delete el.dataset.fitTight;
  if (!box || !text) return;
  text.style.fontSize = "";
  const base = parseFloat(el.dataset.basePt || "14");
  const pad = parseFloat(getComputedStyle(box).paddingLeft) + parseFloat(getComputedStyle(box).paddingRight);
  const overflowing = () => text.getBoundingClientRect().width > box.clientWidth - pad + 0.5;
  let size = base;
  while (overflowing() && size > 1) {
    size = Math.max(1, size - STEP_PT);
    text.style.fontSize = `${size}pt`;
  }
  if (size < base) el.dataset.fitPt = String(size);
  if (size < Math.min(minPt, base)) el.dataset.fitTight = "1";
}

/** Does Angsana New actually render here? (fonts.check alone is true for any system family name.) */
export function hasAngsana() {
  if (typeof document === "undefined") return true;
  let checked = true;
  try {
    checked = document.fonts.check('14pt "Angsana New"');
  } catch {
    checked = true;
  }
  const c = document.createElement("canvas").getContext("2d");
  if (!c) return checked;
  const sample = "ข้าพเจ้า แบบฟอร์ม 0123456789";
  c.font = '40px monospace';
  const mono = c.measureText(sample).width;
  c.font = '40px "Angsana New", monospace';
  return checked && c.measureText(sample).width !== mono;
}
