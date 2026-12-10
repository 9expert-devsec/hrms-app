/**
 * Leave cancel rules (round 42), in their own module since round 48 so the
 * leave kind adapter (lib/leave/kind.js) can use them without an import
 * cycle; lib/leave/cancel.js re-exports them under the same names.
 */

/**
 * A6 — may the owner ask to cancel this leave now? Any time after final
 * approval, also after the leave dates; HR decides.
 */
export function cancelRequestAllowed(leave) {
  return leave?.status === "approved";
}

/**
 * A7 — what a cancel gives back: the whole leave (no partial cancel), in
 * hours. The one place to change if partial cancels are ever allowed.
 */
export function cancelReturnHours(leave) {
  return Number(leave?.totalHours) || 0;
}
