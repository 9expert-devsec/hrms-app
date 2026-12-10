import "server-only";
import Leave from "@/models/Leave";
import WfhRequest from "@/models/WfhRequest";
import Employee from "@/models/Employee";
import { HOURS_PER_DAY, dateKeyOf } from "@/lib/leave/countLeave";
import { LeaveError } from "@/lib/leave/errors";
import { WFH_TYPE_NAME } from "@/lib/wfh/rules";
import { APPROVAL_TABS, WAITING_TABS, employeesById, iso, roleOn, str, submittedAt, tabQuery, viewerOf } from "./engine";

/**
 * อนุมัติคำขอ (round 47; was อนุมัติการลา): the approval page lists leave
 * and Work from home together — the same tabs, the same queries
 * (engine.tabQuery: both kinds have the same step fields), the counts and
 * the sidebar badge summed over both. Each item carries `kind`.
 */

export { APPROVAL_TABS };

/** Kinds listed on the approval page: key → model. */
const KINDS = [
  { key: "leave", Model: Leave },
  { key: "wfh", Model: WfhRequest },
];

const hoursPerDayOf = (s) => (Number(s?.hoursPerDay) > 0 ? Number(s.hoursPerDay) : HOURS_PER_DAY);

/** One list card. Leave fields unchanged; a WFH item shows "Work from home" as its type. */
export function listItem(kind, doc, emp, role) {
  return {
    _id: str(doc._id),
    kind,
    employee: emp || { name: "-", department: "", photoUrl: null, photoCrop: null },
    leaveTypeName: kind === "wfh" ? WFH_TYPE_NAME : doc.leaveTypeName || "-",
    unit: doc.unit || "full_day",
    startDate: dateKeyOf(doc.startDate),
    endDate: dateKeyOf(doc.endDate),
    halfDayPeriod: doc.halfDayPeriod || null,
    startTime: doc.startTime || null,
    endTime: doc.endTime || null,
    totalHours: doc.totalHours ?? (doc.totalDays || 0) * HOURS_PER_DAY,
    status: doc.status,
    revision: doc.revision || 1,
    submittedAt: iso(submittedAt(doc)),
    myRole: role,
  };
}

async function countTab(t, v, userId) {
  const q = tabQuery(t, v, userId);
  if (!q) return 0;
  const n = await Promise.all(KINDS.map((k) => k.Model.countDocuments(q)));
  return n.reduce((a, b) => a + b, 0);
}

/** Badge counts for the caller (leave + WFH): { approve, acknowledge, hr, cancel }. */
export async function approvalCounts(session) {
  const v = await viewerOf(session);
  const out = { approve: 0, acknowledge: 0, hr: 0, cancel: 0 };
  await Promise.all(
    WAITING_TABS.map(async (t) => {
      out[t] = await countTab(t, v, session.user.id);
    })
  );
  return out;
}

/** Which tabs this user has (a tab that is always empty is left out) + counts. */
export async function approvalTabs(session) {
  const v = await viewerOf(session);
  const counts = { approve: 0, acknowledge: 0, hr: 0, cancel: 0 };
  for (const t of WAITING_TABS) counts[t] = await countTab(t, v, session.user.id);
  const mapped = v.emp
    ? !!(await Employee.exists({ $or: [{ leaveApprover1Id: v.emp._id }, { leaveApprover2Id: v.emp._id }] }))
    : false;
  const tabs = [];
  if (mapped || counts.approve) tabs.push("approve");
  if (mapped || counts.acknowledge) tabs.push("acknowledge");
  if (v.isSigner) tabs.push("hr", "cancel");
  tabs.push("done");
  return { tabs, counts, isSigner: v.isSigner, noSigner: !v.signerIds.length, linked: !!v.emp };
}

const LIST_FIELDS = "employeeId leaveTypeName unit startDate endDate halfDayPeriod startTime endTime totalHours totalDays status revision history createdAt updatedAt approver1Id approver2Id";

/** GET ?tab= — the caller's list for one tab, both kinds (newest first for `done`, else oldest first). */
export async function listApprovals(session, tab) {
  if (!APPROVAL_TABS.includes(tab)) throw new LeaveError("แท็บไม่ถูกต้อง", 400);
  const v = await viewerOf(session);
  const q = tabQuery(tab, v, session.user.id);
  if (!q) return { items: [], hoursPerDay: hoursPerDayOf(v.settings) };
  const done = tab === "done";
  const rows = (
    await Promise.all(
      KINDS.map(async (k) =>
        (await k.Model.find(q).select(LIST_FIELDS).sort(done ? { updatedAt: -1 } : { createdAt: 1 }).limit(done ? 100 : 500).lean()).map((doc) => ({ kind: k.key, doc }))
      )
    )
  ).flat();
  rows.sort((a, b) => (done ? b.doc.updatedAt - a.doc.updatedAt : a.doc.createdAt - b.doc.createdAt));
  const shown = done ? rows.slice(0, 100) : rows;
  const emps = await employeesById([...new Set(shown.map((r) => str(r.doc.employeeId)))]);
  return {
    items: shown.map((r) => listItem(r.kind, r.doc, emps.get(str(r.doc.employeeId)), roleOn(tab, r.doc, v, session.user.id))),
    hoursPerDay: hoursPerDayOf(v.settings),
  };
}
