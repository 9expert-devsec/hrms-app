import "server-only";
import { getSignature } from "@/lib/offsite";
import { getOwnEmployee } from "@/lib/rbac/scopeQueries";
import { HOURS_PER_DAY, dateKeyOf } from "@/lib/leave/countLeave";
import { LeaveError } from "@/lib/leave/errors";
import * as flow from "@/lib/approvalFlow/engine";
import * as cancelFlow from "@/lib/approvalFlow/cancel";
import { listItem } from "@/lib/approvalFlow/inbox";
import { wfhKind } from "@/lib/wfh/kind";

/**
 * Work from home approval (round 47): the shared approval engine with the
 * WFH kind — approver (1) or (2) decides, the other acknowledges (never
 * blocking HR), an HR signer signs; the same 409 race guard, self-approval
 * rule (A5) and "not your own request at step 1" rule as leave.
 */

export const wfhStep1 = (session, id, body) => flow.decideStep1(wfhKind, session, id, body);
export const wfhAcknowledge = (session, id, body) => flow.acknowledge(wfhKind, session, id, body);
export const wfhHr = (session, id, body) => flow.decideHr(wfhKind, session, id, body);
/** Round 48: the requester or approver (1)/(2) asks to cancel an approved WFH; an HR signer decides. */
export const wfhRequestCancel = (session, id, body) => cancelFlow.requestCancel(wfhKind, session, id, body);
export const wfhDecideCancel = (session, id, body) => cancelFlow.decideCancel(wfhKind, session, id, body);

const ROLE_TEXT = { owner: "ผู้ขอ", approver1: "ผู้อนุมัติ (1)", approver2: "ผู้อนุมัติ (2)" };

/** The cancel request as the pages show it ("ขอยกเลิกโดย <name> (ผู้ขอ / ผู้อนุมัติ (1))"). */
export function cancelRequestOut(c) {
  if (!c) return null;
  return {
    requestedAt: flow.iso(c.requestedAt),
    reason: c.reason || "",
    requestedByName: c.requestedByName || "",
    requestedByRole: c.requestedByRole || "owner",
    requestedByText: ROLE_TEXT[c.requestedByRole || "owner"],
    decision: c.decision || null,
    decidedAt: flow.iso(c.decidedAt),
    decidedByName: c.decidedByName || "",
    note: c.note || "",
    selfApproved: !!c.selfApproved,
  };
}

const hoursPerDayOf = (s) => (Number(s?.hoursPerDay) > 0 ? Number(s.hoursPerDay) : HOURS_PER_DAY);
const { str, iso } = flow;

/**
 * One WFH request for the อนุมัติคำขอ detail panel — the leave detail's shape
 * (`leave` holds the request, so the page's panels serve both kinds), with
 * the WFH rows (reason, address, contacts) instead of type / quota / last
 * leave, and no HR stats. Who may open it: anyone the flow names, or the owner.
 */
export async function wfhApprovalDetail(session, id) {
  const r = await flow.loadDoc(wfhKind, id);
  const v = await flow.viewerOf(session);
  const own = !flow.namedOn(session, r, v) ? await getOwnEmployee(session, "_id") : null;
  if (!flow.namedOn(session, r, v) && !(own && str(own._id) === str(r.employeeId))) throw new LeaveError(wfhKind.msg.notFound, 404);

  const approverIds = [r.approver1Id, r.approver2Id].filter(Boolean).map(str);
  const [emps, hrSigners] = await Promise.all([flow.employeesById([str(r.employeeId), ...approverIds]), flow.signerNames(v.signerIds)]);
  const { self, actions } = flow.stepActions(r, v);
  const profileSignature = (actions.step1 || actions.acknowledge || actions.hr) && v.emp ? !!(await getSignature(v.emp._id))?.png : false;

  return {
    kind: "wfh",
    hoursPerDay: hoursPerDayOf(v.settings),
    leave: {
      ...listItem("wfh", r, emps.get(str(r.employeeId)), null),
      reasonType: r.reasonType,
      reasonDetail: r.reasonDetail || "",
      workAddress: r.workAddress || "",
      contactPhone: r.contactPhone || "",
      contactLine: r.contactLine || "",
      contactOther: r.contactOther || "",
      excludedDates: (r.excludedDates || []).map((x) => ({ date: dateKeyOf(x.date), reason: x.reason || "" })),
      attachments: [],
      autoApproved: !!r.autoApproved,
      approvers: approverIds.map((aid, i) => ({ role: i === 0 ? "approver1" : "approver2", name: emps.get(aid)?.name || "-" })),
      step1: flow.stepOut(r.step1),
      ack: flow.stepOut(r.step1Ack),
      hr: flow.stepOut(r.hrStep),
      returnInfo: r.returnInfo ? { step: r.returnInfo.step, byName: r.returnInfo.byName || "", at: iso(r.returnInfo.at), reason: r.returnInfo.reason || "" } : null,
      withdrawnAt: iso(r.withdrawnAt),
      cancelRequest: cancelRequestOut(r.cancelRequest),
    },
    quota: null,
    hrSigners,
    noSigner: !v.signerIds.length,
    viewerName: v.emp ? flow.nameOf(v.emp) : "",
    stats: null,
    actions: {
      ...actions,
      cancel: r.status === "cancel_requested" && v.isSigner && self.allowed,
      cancelSelf: r.status === "cancel_requested" && v.isSigner && self.allowed && self.self,
    },
    profileSignature,
  };
}
