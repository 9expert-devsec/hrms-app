import "server-only";
import LeaveSettings from "@/models/LeaveSettings";
import { runAfterResponse } from "@/lib/mail/postmark";
import { buildLeaveEmail } from "@/lib/mail/leaveTemplates";
import { HOURS_PER_DAY } from "@/lib/leave/countLeave";
import { addStepEmails, deliverPlan, emailPlan, requesterNameOf } from "@/lib/approvalFlow/notify";

/**
 * Leave email notifications — the ONE place they are decided (same pattern
 * as lib/offsiteNotify.js). Called right after a successful save with the
 * event that action produced. Emails go out after the response, never to
 * the person who acted, and a failure is logged in EmailLog, never thrown.
 * The step events are the shared approval engine's (lib/approvalFlow/notify.js,
 * prefix "leave"); the cancel events are leave-only.
 *
 *   submitted (also resubmitted) → approver (1) + (2)       (leave_approval_pending)
 *                                  auto-approve: HR signers (leave_hr_pending)
 *   step1_approved               → HR signers                (leave_hr_pending)
 *                                  + the acknowledger        (leave_ack_pending)
 *   returned (either step)       → requester                 (leave_returned)
 *   hr_approved                  → requester                 (leave_approved)
 *   cancel_requested             → HR signers                (leave_cancel_pending)
 *   cancel_approved              → requester                 (leave_cancel_approved)
 *                                  + the step-1 decider, FYI (leave_cancel_fyi)
 *   cancel_rejected              → requester, with the note  (leave_cancel_rejected)
 */

const str = (v) => (v == null ? "" : String(v));

/** [{ type, employeeId }] for one event, de-duplicated. */
export function planLeaveEmails(leave, event, hrSignerIds = []) {
  const { plan, add } = emailPlan();
  if (addStepEmails(add, leave, event, hrSignerIds, "leave")) return plan;
  if (event === "cancel_requested") {
    for (const id of hrSignerIds) add("leave_cancel_pending", id);
  } else if (event === "cancel_approved") {
    add("leave_cancel_approved", leave.employeeId);
    // FYI to the step-1 decider (none for an auto-approved step 1).
    if (!leave.step1?.auto && str(leave.step1?.employeeId) !== str(leave.employeeId)) add("leave_cancel_fyi", leave.step1?.employeeId);
  } else if (event === "cancel_rejected") {
    add("leave_cancel_rejected", leave.employeeId);
  }
  return plan;
}

const URL_OF = {
  leave_approval_pending: (l) => `/dashboard/leave/approve?tab=approve&id=${l._id}`,
  leave_hr_pending: (l) => `/dashboard/leave/approve?tab=hr&id=${l._id}`,
  leave_ack_pending: (l) => `/dashboard/leave/approve?tab=acknowledge&id=${l._id}`,
  leave_returned: (l) => `/dashboard/leave/request?id=${l._id}`,
  leave_approved: () => "/dashboard/leave/history",
  leave_cancel_pending: (l) => `/dashboard/leave/approve?tab=cancel&id=${l._id}`,
  leave_cancel_approved: (l) => `/dashboard/leave/document?id=${l._id}`,
  leave_cancel_fyi: (l) => `/dashboard/leave/document?id=${l._id}`,
  leave_cancel_rejected: (l) => `/dashboard/leave/document?id=${l._id}`,
};

async function deliver(leave, plan, actorUserId, settings) {
  const ctx = {
    leave,
    requesterName: await requesterNameOf(leave.employeeId),
    approverName: leave.step1?.name || "",
    returnInfo: leave.returnInfo,
    hoursPerDay: Number(settings?.hoursPerDay) > 0 ? Number(settings.hoursPerDay) : HOURS_PER_DAY,
  };
  await deliverPlan(leave, plan, actorUserId, { ctx, build: buildLeaveEmail, urlOf: URL_OF });
}

/**
 * Called after a leave action is saved. `event`: submitted | step1_approved |
 * returned | hr_approved | cancel_requested | cancel_approved |
 * cancel_rejected. Resolves quickly inside a request.
 */
export async function notifyLeave(doc, event, session) {
  try {
    const leave = doc?.toObject ? doc.toObject() : doc;
    if (!leave) return;
    const settings = await LeaveSettings.findOne({ key: "default" }).select("hrSigners hoursPerDay").lean();
    const plan = planLeaveEmails(leave, event, (settings?.hrSigners || []).map(str));
    if (!plan.length) return;
    const actorUserId = str(session?.user?.id);
    await runAfterResponse(() => deliver(leave, plan, actorUserId, settings));
  } catch (e) {
    console.error("[leave] notify failed:", e?.message || e);
  }
}
