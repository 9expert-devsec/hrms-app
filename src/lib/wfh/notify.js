import "server-only";
import LeaveSettings from "@/models/LeaveSettings";
import { runAfterResponse } from "@/lib/mail/postmark";
import { buildWfhEmail } from "@/lib/mail/wfhTemplates";
import { HOURS_PER_DAY } from "@/lib/leave/countLeave";
import { addStepEmails, deliverPlan, emailPlan, requesterNameOf } from "@/lib/approvalFlow/notify";

/**
 * Work from home emails (round 47): the shared approval engine's step events
 * (lib/approvalFlow/notify.js) with the type prefix "wfh" — submitted →
 * approvers (or HR signers when auto-approve), step 1 approved → HR signers
 * + the acknowledger, returned → requester, HR approved → requester.
 * EmailLog types: wfh_*.
 */

const str = (v) => (v == null ? "" : String(v));

const APPROVE = "/dashboard/leave/approve";
const URL_OF = {
  wfh_approval_pending: (r) => `${APPROVE}?tab=approve&kind=wfh&id=${r._id}`,
  wfh_hr_pending: (r) => `${APPROVE}?tab=hr&kind=wfh&id=${r._id}`,
  wfh_ack_pending: (r) => `${APPROVE}?tab=acknowledge&kind=wfh&id=${r._id}`,
  wfh_returned: (r) => `/dashboard/wfh?id=${r._id}`,
  wfh_approved: (r) => `/dashboard/wfh?id=${r._id}`,
};

export function planWfhEmails(request, event, hrSignerIds = []) {
  const { plan, add } = emailPlan();
  addStepEmails(add, request, event, hrSignerIds, "wfh");
  return plan;
}

/** Called after a WFH action is saved (the engine's kind.notify). Never throws. */
export async function notifyWfh(doc, event, session) {
  try {
    const request = doc?.toObject ? doc.toObject() : doc;
    if (!request) return;
    const settings = await LeaveSettings.findOne({ key: "default" }).select("hrSigners hoursPerDay").lean();
    const plan = planWfhEmails(request, event, (settings?.hrSigners || []).map(str));
    if (!plan.length) return;
    const actorUserId = str(session?.user?.id);
    await runAfterResponse(async () => {
      const ctx = {
        request,
        requesterName: await requesterNameOf(request.employeeId),
        approverName: request.step1?.name || "",
        returnInfo: request.returnInfo,
        hoursPerDay: Number(settings?.hoursPerDay) > 0 ? Number(settings.hoursPerDay) : HOURS_PER_DAY,
      };
      await deliverPlan(request, plan, actorUserId, { ctx, build: buildWfhEmail, urlOf: URL_OF });
    });
  } catch (e) {
    console.error("[wfh] notify failed:", e?.message || e);
  }
}
