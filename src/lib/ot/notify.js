import "server-only";
import OtWorkRequest from "@/models/OtWorkRequest";
import { runAfterResponse } from "@/lib/mail/postmark";
import { buildOtEmail } from "@/lib/mail/otTemplates";
import { dateKeyOf } from "@/lib/leave/countLeave";
import { deliverPlan, emailPlan, requesterNameOf } from "@/lib/approvalFlow/notify";

/**
 * OT request emails (round 53; same pattern as lib/wfh/notify.js). EmailLog types ot_*:
 *   submitted (also resubmitted, and a changed day) → approver (1) + (2)   ot_approval_pending
 *                                                    none when auto-approved
 *   approved  → requester                                                  ot_approved
 *   returned  → requester ("ไม่อนุมัติ", with the reason)                   ot_returned
 *   cancelled (an APPROVED request, by its owner) → the approver who approved   ot_cancelled
 * A changed day sends ONE email about the new request that names the day it
 * replaces — never a second one about the cancellation.
 */

const str = (v) => (v == null ? "" : String(v));

const APPROVE = "/dashboard/leave/approve";
const MINE = "/dashboard/ot/request";
const URL_OF = {
  ot_approval_pending: (r) => `${APPROVE}?tab=approve&kind=ot&id=${r._id}`,
  ot_approved: () => MINE,
  ot_returned: () => MINE,
  ot_cancelled: (r) => `${APPROVE}?tab=done&kind=ot&id=${r._id}`,
};

export function planOtEmails(request, event) {
  const { plan, add } = emailPlan();
  if (event === "submitted") {
    if (request.status === "pending_approval") {
      add("ot_approval_pending", request.approver1Id);
      add("ot_approval_pending", request.approver2Id);
    }
  } else if (event === "approved") {
    add("ot_approved", request.employeeId);
  } else if (event === "returned") {
    add("ot_returned", request.employeeId);
  } else if (event === "cancelled") {
    if (!request.step1?.auto) add("ot_cancelled", request.step1?.employeeId);
  }
  return plan;
}

/** Called after an OT request action is saved (the engine's kind.notify). Never throws. */
export async function notifyOt(doc, event, session) {
  try {
    const request = doc?.toObject ? doc.toObject() : doc;
    if (!request) return;
    const plan = planOtEmails(request, event);
    if (!plan.length) return;
    const actorUserId = str(session?.user?.id);
    await runAfterResponse(async () => {
      const old = event === "submitted" && request.replacesId ? await OtWorkRequest.findById(request.replacesId).select("date startTime endTime").lean() : null;
      const ctx = {
        request: { ...request, date: dateKeyOf(request.date) },
        requesterName: await requesterNameOf(request.employeeId),
        approverName: request.step1?.name || "",
        returnInfo: request.returnInfo,
        replaced: old ? { date: dateKeyOf(old.date), startTime: old.startTime, endTime: old.endTime } : null,
      };
      await deliverPlan(request, plan, actorUserId, { ctx, build: buildOtEmail, urlOf: URL_OF });
    });
  } catch (e) {
    console.error("[ot-request] notify failed:", e?.message || e);
  }
}
