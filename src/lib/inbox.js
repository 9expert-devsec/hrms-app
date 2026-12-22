import "server-only";
import { badgeCounts } from "@/lib/offsite";
import { approvalCounts } from "@/lib/leave/approval";
import { canAccess } from "@/lib/rbac/access";

/**
 * "รอคุณดำเนินการ" — everything waiting on the caller, in one place (the
 * top-bar bell, the dashboard card, the sidebar badges). Built from the SAME
 * rules the lists use, never a copy of them:
 *   - off-site invitations / approvals: lib/offsite.js badgeCounts (step 1
 *     for the leader, steps 2–3 for the approver, reconfirms included)
 *   - leave: step-1 approvals, open รับทราบ tasks and (HR signers) the HR
 *     step and cancel requests, as the อนุมัติการลา tabs list them
 *     (lib/leave/approval.js)
 * OT has no group: since round 45 it is a record with nothing to approve.
 * Only countDocuments on small, filtered sets. Only groups with something
 * waiting are returned, so a group the caller cannot act on never appears.
 * Callers must have called dbConnect() first.
 */

export const INBOX_GROUPS = {
  offsite_invites: { label: "คำเชิญทำงานนอกสถานที่", href: "/dashboard/offsite?tab=invites" },
  offsite_approvals: { label: "คำขอทำงานนอกสถานที่ที่รอคุณอนุมัติ / ยืนยันอีกครั้ง", href: "/dashboard/offsite?tab=approvals" },
  // Leave, Work from home and (round 53) OT requests — lib/approvalFlow/inbox.js counts all three.
  leave_approvals: { label: "คำขอลา / Work from home / OT ที่รอคุณอนุมัติ", href: "/dashboard/leave/approve" },
};

/**
 * Leaves waiting on the caller (round 41): step-1 approvals + open รับทราบ
 * tasks + the HR step for HR signers — the same queries as the อนุมัติการลา
 * tabs (lib/leave/approval.js). Decided by the leave, not by a role.
 */
async function leaveCount(session) {
  const { approve, acknowledge, hr, cancel } = await approvalCounts(session);
  return approve + acknowledge + hr + cancel;
}

/** { total, items: [{ key, label, count, href }] } — only groups with count > 0. */
export async function inboxCounts(session) {
  const user = session?.user;
  const counts = {};
  if (canAccess(user, "offsite_self")) {
    const { invites, approvals } = await badgeCounts(session);
    counts.offsite_invites = invites;
    counts.offsite_approvals = approvals;
  }
  counts.leave_approvals = await leaveCount(session);

  const items = Object.entries(INBOX_GROUPS)
    .map(([key, g]) => ({ key, label: g.label, href: g.href, count: counts[key] || 0 }))
    .filter((i) => i.count > 0);
  return { total: items.reduce((sum, i) => sum + i.count, 0), items };
}
