"use client";

import { useEffect } from "react";
import { fitPreview, shrinkValues, trimLeaders } from "../print/fit";
import FontMissingNote from "../print/FontNote";
import { PRINT_READY_EVENT } from "../offsite/PrintFit";
import { placeSignatures, prepareSignatures } from "../offsite/printSignatures";

/** Smallest a leave fill-in value may shrink to before it wraps (the form's body is 11.9 pt). */
const MIN_VALUE_PT = 8;

/**
 * The leave form's fitting — the off-site PrintFit steps, minus member
 * pagination (one sheet, always): after the fonts and signatures are ready,
 * shrink values that do not fit their dots (components/print/fit.js), trim
 * the leaders, set the signatures on their lines, then mark the form
 * print-ready (data-print-ready on .pf-doc + PRINT_READY_EVENT, which enables
 * PrintButton). Measured at 100 %; only then is the preview zoomed:
 *   - `fitTo` (a ref): fit the sheet to that element's width (the document
 *     page's column), with --pf-fit set on the element;
 *   - none: the print page — fit the screen width, like off-site.
 * `version` re-runs it when the form's content changes. Shows the shared
 * font-missing note (screen only).
 */
export default function LeavePrintFit({ fitTo = null, version = "" }) {
  useEffect(() => {
    let cancelled = false;
    let ro = null;
    const target = fitTo?.current || document.documentElement;
    const zoom = () => (fitTo?.current ? fitPreview(fitTo.current, fitTo.current.clientWidth) : fitPreview());
    const run = async () => {
      // Measure at 100 %.
      target.style.setProperty("--pf-fit", "1");
      const doc = document.querySelector(".lf-doc");
      if (doc) delete doc.dataset.printReady;
      await Promise.all([document.fonts?.ready, prepareSignatures()]);
      if (cancelled) return;
      shrinkValues(document, { minPt: MIN_VALUE_PT });
      trimLeaders();
      placeSignatures();
      if (doc) doc.dataset.printReady = "true";
      window.dispatchEvent(new Event(PRINT_READY_EVENT));
      zoom();
      if (fitTo?.current && typeof ResizeObserver !== "undefined") {
        ro = new ResizeObserver(zoom);
        ro.observe(fitTo.current);
      } else {
        window.addEventListener("resize", zoom);
      }
    };
    run();
    return () => {
      cancelled = true;
      ro?.disconnect();
      window.removeEventListener("resize", zoom);
    };
  }, [fitTo, version]);

  return <FontMissingNote />;
}
