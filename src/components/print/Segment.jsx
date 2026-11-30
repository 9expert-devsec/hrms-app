/**
 * Building blocks shared by the printable forms (off-site OffsitePrintForm,
 * leave LeaveFormQF), moved verbatim from the off-site form. Server-renderable
 * (no hooks). CSS: components/print/printCss.js PF_SEGMENT_CSS.
 *
 *   Stops  one line of fixed tab stops (x in pt from the page's left edge)
 *   L      a label at a tab stop        Icon  a mark (Box) at a tab stop
 *   S      a typed-dot fill-in: empty → dots end to end; with a value → 3-pt
 *          gap, the value, 3-pt gap, dots to the end (or centred between two
 *          runs). components/print/fit.js shrinks a value that does not fit.
 *          `overlay` (opt-in): the dots run unbroken and the value sits on them.
 *   Box    the checkbox square, ticked or not
 */
import { Children, cloneElement } from "react";

// Leaders are typed periods, like Word's: rendered long and clipped, then trimmed to whole dots by fit.js trimLeaders.
export const DOT_FILL = ".".repeat(240);

/** pt with at most 2 decimals. */
export const pt = (n) => `${+n.toFixed(2)}pt`;

export function Box({ checked }) {
  return (
    <svg width="10.1pt" height="10.1pt" viewBox="0 0 12 12" aria-hidden="true" className="pf-box">
      <rect x="0.5" y="0.5" width="11" height="11" fill="#fff" stroke="#000" strokeWidth="0.9" />
      {checked && <path d="M2.6 6.2 L5 8.7 L9.6 3.3" fill="none" stroke="#000" strokeWidth="1.4" />}
    </svg>
  );
}

/**
 * One line of fixed tab stops, like the Word original: each child starts at
 * page x `at` (pt) and, unless it is the last, ends at `to`. `base` = page x
 * of the container's left edge.
 */
export function Stops({ base, children }) {
  let cursor = base;
  return (
    <div className="pf-row">
      {Children.toArray(children).map((child) => {
        const { at, to } = child.props;
        const style = { marginLeft: pt(at - cursor), ...(to != null && { flex: `0 0 ${pt(to - at)}` }) };
        cursor = to ?? at;
        return cloneElement(child, { style });
      })}
    </div>
  );
}

/** A label (or any fixed text) at a tab stop. */
export const L = ({ children, style }) => (
  <span className="pf-l" style={style}>
    {children}
  </span>
);

/** A box / radio mark at a tab stop. */
export const Icon = ({ children, style }) => (
  <span className="pf-icon" style={style}>
    {children}
  </span>
);

/**
 * A dotted fill-in from `at` to `to`. Empty: dots end to end. With a value:
 * 3-pt gap, the value, 3-pt gap, dots to the end — or, `center`ed, dots on
 * both sides of it. PrintFit shrinks a value that does not fit, then lets it
 * wrap.
 */
export function S({ children, style, base = 14, center = false, overlay = false }) {
  const has = children != null && children !== "" && children !== false;
  if (overlay) {
    // Opt-in (leave form, round 44): the dots run unbroken from end to end and
    // the value is written ON them, lifted by --pf-lift (PF_OVERLAY_CSS); fit.js
    // shrinks it to fit and never wraps it. The default markup below is unchanged.
    return (
      <span className="pf-seg pf-seg-over" style={style} data-fit="over" data-base-pt={base}>
        <span className="pf-dots">{DOT_FILL}</span>
        {has && (
          <span className={center ? "pf-over pf-over-c" : "pf-over"}>
            <span className="pf-vt">{children}</span>
          </span>
        )}
      </span>
    );
  }
  return (
    <span className="pf-seg" style={style} data-fit="line" data-base-pt={base}>
      {has && center && <span className="pf-dots pf-dots-l">{DOT_FILL}</span>}
      {has && (
        <span className="pf-val">
          <span className="pf-vt">{children}</span>
        </span>
      )}
      <span className="pf-dots">{DOT_FILL}</span>
    </span>
  );
}
