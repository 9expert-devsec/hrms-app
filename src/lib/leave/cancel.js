import "server-only";
import { leaveKind } from "@/lib/leave/kind";
import * as cancel from "@/lib/approvalFlow/cancel";

/**
 * Cancelling a leave after final approval (QF-HRD-001), round 42.
 * Callers must have called dbConnect().
 *
 *   approved ─ owner asks (reason) ─► cancel_requested ─ HR signer ─┬─ approve → cancelled (days come back)
 *                                                                    └─ reject  → approved
 *
 * The quota is derived from the status (lib/leave/flow.js): while
 * cancel_requested the hours still count as used; once cancelled they do
 * not, so nothing else is written. Self-approval: the round-41 rule
 * (hrSelfApproval). Decisions are one conditional update (409 when lost).
 *
 * Round 48: the request / decision logic is the shared cancel flow
 * (lib/approvalFlow/cancel.js) run with the leave KIND — owner only, the
 * same messages, history and emails. A6 / A7: lib/leave/cancelRules.js.
 */

export { cancelRequestAllowed, cancelReturnHours } from "@/lib/leave/cancelRules";

/** Owner: approved → cancel_requested, with a reason. */
export const requestCancel = (session, id, body) => cancel.requestCancel(leaveKind, session, id, body);

/** HR signer: cancel_requested → cancelled (approved) or back to approved (rejected). */
export const decideCancel = (session, id, body) => cancel.decideCancel(leaveKind, session, id, body);
