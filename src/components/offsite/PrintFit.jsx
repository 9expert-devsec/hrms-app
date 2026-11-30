"use client";

import { useEffect } from "react";
import { placeSignatures, prepareSignatures } from "./printSignatures";
import { fitPreview, shrinkValues, trimLeaders } from "../print/fit";
import FontMissingNote from "../print/FontNote";

/** Fired on window (and data-print-ready="true" set on .pf-doc) once the form may be printed. */
export const PRINT_READY_EVENT = "pf-print-ready";

const PX_PER_PT = 96 / 72;
// A sheet must hold its whole body: page 1's HR box (bottom ≈ 831.5 pt at the normal pitch) has to stay on it.
const BODY_LIMIT_PT = 832;
const CONT_TEMPLATE = "[data-pf-cont-template]";
const LH_PT = 18.92; // Word's single spacing for Angsana New 14 pt (the original)
const MIN_LH_PT = 16;
// fitPreview, trimLeaders, the value shrink and the font check are shared with the leave form (components/print/fit.js).

/** Does this sheet's body end inside the sheet? */
function bodyFits(sheet) {
  const bottom = sheet.querySelector(".pf-body").getBoundingClientRect().bottom;
  return (bottom - sheet.getBoundingClientRect().top) / PX_PER_PT <= BODY_LIMIT_PT;
}

/**
 * When wrapped values push page 1 past the footer, tighten its line pitch
 * just enough (never below 16 pt).
 */
function compactPage1(sheet) {
  const body = sheet.querySelector(".pf-body");
  body.style.removeProperty("--lh");
  delete body.dataset.compactLh;
  let lh = LH_PT;
  while (!bodyFits(sheet) && lh > MIN_LH_PT) {
    lh = Math.max(MIN_LH_PT, +(lh - 0.1).toFixed(2));
    body.style.setProperty("--lh", `${lh}pt`);
  }
  if (lh < LH_PT) body.dataset.compactLh = String(lh);
}

/**
 * A new sheet before the regulations page; returns its .pf-body. With
 * `members`, it carries the "(ต่อ)" title and the table header; without,
 * only the logo and the doc number (a sheet for the closing block alone).
 */
function addSheet(template, { members }) {
  const sheet = template.cloneNode(true);
  sheet.removeAttribute("hidden");
  sheet.removeAttribute("data-pf-cont-template");
  if (members) {
    sheet.dataset.testid = "offsite-print-continuation";
  } else {
    sheet.dataset.testid = "offsite-print-closing";
    sheet.querySelector(".pf-title").remove();
    sheet.querySelector(".pf-mtable").remove();
  }
  template.before(sheet);
  return sheet.querySelector(".pf-body");
}

const sheetOf = (el) => el.closest(".pf-sheet");

/**
 * Flow: page 1's fields → member rows → closing block (หมายเหตุ, approval
 * table, HR box) → regulations. Page 1 is settled with one member row and
 * the closing block in place (its line pitch tightened if wrapped fields
 * need it). If every row and the closing block then fit, page 1 is final.
 * Otherwise the closing block leaves page 1, whole rows fill page 1 to the
 * bottom margin, the rest fill continuation sheets by the same test, and the
 * closing block goes right after the last row — on that sheet if it fits,
 * else on a sheet of its own. Every sheet takes at least one row, so this
 * always ends; the closing block is never split.
 */
function paginateMembers() {
  const sheet = document.querySelector(".pf-sheet");
  const rows = [...sheet.querySelectorAll(".pf-mtable tbody tr")];
  const template = document.querySelector(CONT_TEMPLATE);
  const closing = sheet.querySelector(".pf-closing");
  const tbody = rows[0]?.parentElement;
  rows.slice(1).forEach((row) => row.remove());
  compactPage1(sheet);
  if (!tbody) return;
  rows.slice(1).forEach((row) => tbody.append(row));
  if (bodyFits(sheet)) return;

  closing.remove();
  let kept = rows.length;
  while (kept > 1 && !bodyFits(sheet)) {
    kept -= 1;
    rows[kept].remove();
  }

  let body = null; // .pf-body of the last sheet that carries rows
  for (const row of rows.slice(kept)) {
    body?.querySelector("tbody").append(row);
    if (!body || !bodyFits(sheetOf(body))) {
      body = addSheet(template, { members: true });
      body.querySelector("tbody").append(row);
    }
  }
  if (body) {
    body.append(closing);
    if (bodyFits(sheetOf(body))) return;
    closing.remove();
  }
  addSheet(template, { members: false }).append(closing);
}

/**
 * The print form must never drop text (ruling OS-6). After the fonts are
 * ready, every value that does not fit its segment is shrunk in 0.25-pt steps
 * down to 11 pt; only below that may it wrap (a single-line field gets a
 * second line, a block field more lines). Shrunk / wrapped elements carry
 * data-fit-pt / data-fit-wrapped so tests can report them. If wrapping would
 * push page 1 past its footer, its line pitch is tightened just enough
 * (data-compact-lh on .pf-body). The member rows are then paginated by
 * measurement (paginateMembers), the dot leaders trimmed to whole periods and
 * the signatures (prepared for print first) set on their dotted lines.
 * Only then is the form print-ready: data-print-ready="true" on
 * .pf-doc and PRINT_READY_EVENT, which enables the print button. Also shows
 * the on-screen-only note when Angsana New is not installed.
 */
export default function PrintFit() {
  useEffect(() => {
    let cancelled = false;
    const onResize = () => fitPreview();
    const fit = () => {
      if (cancelled) return;
      shrinkValues();
      paginateMembers();
      trimLeaders();
    };
    const run = async () => {
      await Promise.all([document.fonts?.ready, prepareSignatures()]);
      if (cancelled) return;
      fit();
      placeSignatures();
      const doc = document.querySelector(".pf-doc");
      if (doc) doc.dataset.printReady = "true";
      window.dispatchEvent(new Event(PRINT_READY_EVENT));
      // Measured at 100 % above; only now scale the screen preview.
      fitPreview();
      window.addEventListener("resize", onResize);
    };
    run();
    return () => {
      cancelled = true;
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return <FontMissingNote />;
}
