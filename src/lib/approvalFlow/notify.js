import "server-only";
import Employee from "@/models/Employee";
import User from "@/models/User";
import { appUrl, sendMail } from "@/lib/mail/postmark";
import { employeeDisplayName, employeeFullNameTh } from "@/lib/employeeName";

/**
 * Emails of the shared approval steps (round 47: moved from
 * lib/leave/notify.js, unchanged; leave and WFH both use it). Each kind
 * names its EmailLog types with its own prefix (leave_*, wfh_*):
 *
 *   submitted (also resubmitted) → approver (1) + (2)       (<p>_approval_pending)
 *                                  auto-approve: HR signers (<p>_hr_pending)
 *   step1_approved               → HR signers                (<p>_hr_pending)
 *                                  + the acknowledger        (<p>_ack_pending)
 *   returned (either step)       → requester                 (<p>_returned)
 *   hr_approved                  → requester                 (<p>_approved)
 *
 * Emails go out after the response, never to the person who acted, and a
 * failure is logged in EmailLog, never thrown.
 */

const str = (v) => (v == null ? "" : String(v));

/** A plan builder: add(type, employeeId), de-duplicated. */
export function emailPlan() {
  const plan = [];
  const add = (type, employeeId) => {
    if (employeeId && !plan.some((p) => p.type === type && p.employeeId === str(employeeId))) plan.push({ type, employeeId: str(employeeId) });
  };
  return { plan, add };
}

/** Adds the step emails of `event` (see above) with the type prefix `p`. Returns true when the event is a step event. */
export function addStepEmails(add, doc, event, hrSignerIds, p) {
  if (event === "submitted") {
    if (doc.status === "pending_hr") for (const id of hrSignerIds) add(`${p}_hr_pending`, id);
    else {
      add(`${p}_approval_pending`, doc.approver1Id);
      add(`${p}_approval_pending`, doc.approver2Id);
    }
  } else if (event === "step1_approved") {
    for (const id of hrSignerIds) add(`${p}_hr_pending`, id);
    add(`${p}_ack_pending`, doc.step1Ack?.expectedBy);
  } else if (event === "returned") {
    add(`${p}_returned`, doc.employeeId);
  } else if (event === "hr_approved") {
    add(`${p}_approved`, doc.employeeId);
  } else {
    return false;
  }
  return true;
}

/**
 * Adds the cancel-after-approval emails (round 42, shared since round 48):
 *   cancel_requested → HR signers                                  (<p>_cancel_pending)
 *   cancel_approved  → requester                                   (<p>_cancel_approved)
 *                      + FYI: the approver who asked, or (asked by
 *                      the requester) the step-1 decider            (<p>_cancel_fyi)
 *   cancel_rejected  → whoever asked (the requester when the
 *                      record does not say), with the note        (<p>_cancel_rejected)
 * A leave's cancelRequest never names who asked (the owner always does), so
 * its emails are exactly round 42's. Returns true for a cancel event.
 */
export function addCancelEmails(add, doc, event, hrSignerIds, p) {
  const askedBy = doc.cancelRequest?.requestedByEmployeeId || null;
  const byApprover = !!askedBy && str(askedBy) !== str(doc.employeeId);
  if (event === "cancel_requested") {
    for (const id of hrSignerIds) add(`${p}_cancel_pending`, id);
  } else if (event === "cancel_approved") {
    add(`${p}_cancel_approved`, doc.employeeId);
    if (byApprover) add(`${p}_cancel_fyi`, askedBy);
    // FYI to the step-1 decider (none for an auto-approved step 1).
    else if (!doc.step1?.auto && str(doc.step1?.employeeId) !== str(doc.employeeId)) add(`${p}_cancel_fyi`, doc.step1?.employeeId);
  } else if (event === "cancel_rejected") {
    add(`${p}_cancel_rejected`, askedBy || doc.employeeId);
  } else {
    return false;
  }
  return true;
}

const NAME_FIELDS = "email userId firstName lastName titleTh firstNameTh lastNameTh nickName";
const nameOf = (emp) => (emp ? employeeFullNameTh(emp) || employeeDisplayName(emp) || "" : "");

/** Login email of the linked User, else Employee.email. */
export async function recipientOf(employeeId) {
  const emp = await Employee.findById(employeeId).select(NAME_FIELDS).lean();
  if (!emp) return null;
  let address = "";
  if (emp.userId) address = (await User.findById(emp.userId).select("email").lean())?.email || "";
  return { userId: emp.userId ? str(emp.userId) : null, address: address || emp.email || "", name: nameOf(emp) };
}

/** The requester's display name for the email copy. */
export async function requesterNameOf(employeeId) {
  return nameOf(await Employee.findById(employeeId).select(NAME_FIELDS).lean()) || "-";
}

/**
 * Sends a plan: `build(type, ctx)` → { subject, html, text }; `urlOf[type](doc)`
 * → the app path of the button. Skips the actor's own emails.
 */
export async function deliverPlan(doc, plan, actorUserId, { ctx, build, urlOf }) {
  await Promise.all(
    plan.map(async ({ type, employeeId }) => {
      const who = await recipientOf(employeeId);
      if (who?.userId && who.userId === actorUserId) return; // never about their own action
      const { subject, html, text } = build(type, { ...ctx, recipientName: who?.name || "", url: appUrl(urlOf[type](doc)) });
      await sendMail({ to: who?.address || "", subject, html, text, tag: type, metadata: { requestId: str(doc._id), docNo: "" } });
    })
  );
}
