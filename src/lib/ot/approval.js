import "server-only";
import OtWorkRequest from "@/models/OtWorkRequest";
import { getOwnEmployee } from "@/lib/rbac/scopeQueries";
import { dateKeyOf } from "@/lib/leave/countLeave";
import { LeaveError } from "@/lib/leave/errors";
import * as flow from "@/lib/approvalFlow/engine";
import { listItem } from "@/lib/approvalFlow/inbox";
import { otKind } from "@/lib/ot/kind";

/**
 * OT request approval (round 53): the shared engine with the OT kind —
 * approver (1) or (2), the first to act decides; approval is final (no HR
 * step, no รับทราบ, no signature); "ไม่อนุมัติ" = returned with a reason.
 * The same 409 race guard as leave and WFH.
 */

/** POST { decision: approved | returned, note, revision } — approver (1) or (2). */
export const otDecide = (session, id, body) => flow.decideStep1(otKind, session, id, body);

const { str, iso } = flow;

/** Approved OT hours / requests of this employee in the request's month, other than this request. */
async function monthApproved(r) {
  const key = dateKeyOf(r.date);
  const [y, m] = key.split("-").map(Number);
  const rows = await OtWorkRequest.find({
    employeeId: r.employeeId,
    status: "approved",
    _id: { $ne: r._id },
    date: { $gte: new Date(Date.UTC(y, m - 1, 1)), $lt: new Date(Date.UTC(y, m, 1)) },
  })
    .select("hours")
    .lean();
  return { month: key.slice(0, 7), hours: rows.reduce((s, x) => s + (x.hours || 0), 0), count: rows.length };
}

/**
 * One OT request for the อนุมัติคำขอ detail panel (`leave` holds the request,
 * as for WFH). Who may open it: approver (1)/(2), whoever acted on it, or the
 * owner — anyone else gets the same 404 as a missing id.
 */
export async function otApprovalDetail(session, id) {
  const r = await flow.loadDoc(otKind, id);
  const v = await flow.viewerOf(session);
  const named = !!flow.step1RoleOf(r, v.empId) || (r.history || []).some((h) => str(h.byUserId) === str(session.user.id) && flow.ACTED_ACTIONS.includes(h.action));
  const own = !named ? await getOwnEmployee(session, "_id") : null;
  if (!named && !(own && str(own._id) === str(r.employeeId))) throw new LeaveError(otKind.msg.notFound, 404);

  const approverIds = [r.approver1Id, r.approver2Id].filter(Boolean).map(str);
  const [emps, month, old] = await Promise.all([
    flow.employeesById([str(r.employeeId), ...approverIds]),
    monthApproved(r),
    r.replacesId ? OtWorkRequest.findById(r.replacesId).select("date startTime endTime hours status").lean() : null,
  ]);
  const role = flow.step1RoleOf(r, v.empId);
  return {
    kind: "ot",
    leave: {
      ...listItem("ot", r, emps.get(str(r.employeeId)), null),
      dayReason: r.dayReason || "",
      work: r.work || "",
      autoApproved: !!r.autoApproved,
      approvers: approverIds.map((aid, i) => ({ role: i === 0 ? "approver1" : "approver2", name: emps.get(aid)?.name || "-" })),
      step1: flow.stepOut(r.step1),
      returnInfo: r.returnInfo ? { step: r.returnInfo.step, byName: r.returnInfo.byName || "", at: iso(r.returnInfo.at), reason: r.returnInfo.reason || "" } : null,
      withdrawnAt: iso(r.withdrawnAt),
      cancelledAt: iso(r.cancelledAt),
      replaces: old ? { date: dateKeyOf(old.date), startTime: old.startTime, endTime: old.endTime, hours: old.hours } : null,
      replacedBy: r.replacedById ? str(r.replacedById) : null,
      changeReason: r.changeReason || "",
    },
    monthApproved: month,
    actions: { step1: r.status === "pending_approval" && role && str(r.employeeId) !== v.empId ? role : null },
  };
}
