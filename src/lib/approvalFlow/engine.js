import "server-only";
import mongoose from "mongoose";
import Employee from "@/models/Employee";
import Department from "@/models/Department";
import LeaveSettings from "@/models/LeaveSettings";
import { getOwnEmployee } from "@/lib/rbac/scopeQueries";
import { getSignature } from "@/lib/offsite";
import { EMPLOYEE_NAME_FIELDS, employeeDisplayName, employeeFullNameTh } from "@/lib/employeeName";
import { normalizePhotoCrop } from "@/lib/photoCrop";
import { signaturePngError } from "@/lib/signaturePng";
import { LeaveError } from "@/lib/leave/errors";
import { WITHDRAWABLE_STATUSES } from "@/lib/leave/flow";

/**
 * The approval engine shared by leave (QF-HRD-001) and Work from home
 * (round 47) — moved, unchanged in behaviour, out of lib/leave/approval.js
 * and lib/leave/requests.js. Every function takes a KIND adapter:
 *
 *   { key: "leave" | "wfh",
 *     Model,                       the mongoose model (same step fields)
 *     msg: { notFound, alreadyActed, notApprover, ownStep1, noAckTask,
 *            ackClosed, hrOwn, withdrawOnly },   kind wording ("ใบลา" / "คำขอ")
 *     notify(doc, event, session), the kind's emails
 *     hrApprovedExtra?(doc),       extra $set on HR approval (leave: hrStats)
 *     finalAtStep1?: true,         round 53 (OT requests): the step-1 approval is
 *                                  FINAL → `approved` (event "approved"); no HR
 *                                  step, no รับทราบ task. Also the auto path of
 *                                  submissionState (no approver → approved).
 *     signature?: false }          round 53: no signature at step 1
 * Leave and WFH set neither option: their behaviour is unchanged.
 *
 *   pending_approval ─ approver (1) or (2), the FIRST to act decides ─┐
 *        approve → pending_hr; the other approver gets a รับทราบ task │
 *        return  → returned (reason required)                         │
 *   pending_hr ─ an HR signer (ตั้งค่าการลา) ─ approve → approved      │
 *                                             return  → returned       │
 *   รับทราบ never blocks HR; it stays open after `approved`, and closes
 *   when the request is returned or cancelled.
 *
 * Every write is ONE conditional update on the expected status (and the
 * revision the caller saw), so a double click or two approvers acting at
 * once apply once; the loser gets 409 (kind.msg.alreadyActed). Both kinds
 * use the same approvers (Employee.leaveApprover1Id / 2Id snapshots) and the
 * same HR signers (LeaveSettings.hrSigners). Callers must have called dbConnect().
 */

export const NO_HR_SIGNER = "ยังไม่ได้ตั้งผู้ลงนามฝ่ายบุคคล — ตั้งได้ที่ ตั้งค่าการลา";
const NOTE_MAX = 1000;
/** Statuses in which an open รับทราบ task may still be done. */
export const ACK_OPEN_STATUSES = ["pending_hr", "approved", "cancel_requested"];
export const ACTED_ACTIONS = ["approved_step1", "acknowledged", "approved_hr", "returned"];

export const oid = (v) => (v && mongoose.isValidObjectId(String(v)) ? new mongoose.Types.ObjectId(String(v)) : null);
export const str = (v) => (v == null ? "" : String(v));
export const nameOf = (emp) => (emp ? employeeFullNameTh(emp) || employeeDisplayName(emp) || "-" : "");
export const iso = (d) => (d ? new Date(d).toISOString() : null);

/* ── who is acting ──────────────────────────────────────────── */

/**
 * The caller's employee, the settings and the HR signer ids (strings). A
 * plain read (no seeding): the inbox badge calls this on every poll.
 */
export async function viewerOf(session) {
  const [emp, settings] = await Promise.all([
    getOwnEmployee(session, `_id ${EMPLOYEE_NAME_FIELDS}`),
    LeaveSettings.findOne({ key: "default" }).select("hrSigners hoursPerDay").lean(),
  ]);
  const signerIds = (settings?.hrSigners || []).map(str);
  return { emp, empId: emp ? str(emp._id) : "", settings: settings || {}, signerIds, isSigner: !!emp && signerIds.includes(str(emp._id)) };
}

/** The caller's role at step 1 of this request: approver1 | approver2 | null. */
export function step1RoleOf(doc, empId) {
  if (!empId) return null;
  if (str(doc.approver1Id) === empId) return "approver1";
  if (str(doc.approver2Id) === empId) return "approver2";
  return null;
}

/**
 * A5 — may this HR signer sign the HR step of this request? Only one place
 * decides it. Someone else's request: yes. Their own: only when no other HR
 * signer exists, and it is then marked as self-approval (อนุมัติตนเอง).
 */
export function hrSelfApproval({ actorEmpId, ownerEmpId, signerIds }) {
  if (str(actorEmpId) !== str(ownerEmpId)) return { allowed: true, self: false };
  const others = signerIds.filter((id) => id !== str(actorEmpId));
  return others.length ? { allowed: false, self: true } : { allowed: true, self: true };
}

/** The actor's signature: the profile one, or a drawn one when none is saved. */
export async function actorSignature(empId, drawn) {
  const saved = await getSignature(empId);
  if (saved?.png) return saved.png;
  if (!drawn) throw new LeaveError("กรุณาลงลายเซ็นก่อน", 400, "signature");
  const err = signaturePngError(drawn);
  if (err) throw new LeaveError(err, 400, "signature");
  return drawn;
}

export function cleanNote(note, { required = false } = {}) {
  const v = String(note || "").trim();
  if (required && !v) throw new LeaveError("กรุณาระบุเหตุผลที่ไม่อนุมัติ", 400, "note");
  if (v.length > NOTE_MAX) throw new LeaveError(`เหตุผลยาวเกิน ${NOTE_MAX} ตัวอักษร`, 400, "note");
  return v;
}

export async function loadDoc(kind, id) {
  const lid = oid(id);
  const doc = lid ? await kind.Model.findById(lid).lean() : null;
  if (!doc) throw new LeaveError(kind.msg.notFound, 404);
  return doc;
}

/**
 * The conditional update: applies only while the request still has
 * `status` (and `revision`, when the caller sent the one it saw). null → 409.
 */
export async function applyOnce(kind, doc, filter, update, revision) {
  const q = { _id: doc._id, ...filter };
  if (Number.isInteger(revision)) q.revision = revision;
  const next = await kind.Model.findOneAndUpdate(q, update, { new: true, runValidators: false });
  if (!next) throw new LeaveError(kind.msg.alreadyActed, 409);
  return next;
}

export const revisionOf = (body) => (Number.isInteger(Number(body?.revision)) && body?.revision !== "" && body?.revision != null ? Number(body.revision) : undefined);

/* ── approval actions ───────────────────────────────────────── */

/** Step 1: approver (1) or (2). decision: approved | returned. */
export async function decideStep1(kind, session, id, body = {}) {
  const doc = await loadDoc(kind, id);
  const { emp, empId } = await viewerOf(session);
  const role = step1RoleOf(doc, empId);
  if (!role) throw new LeaveError(kind.msg.notApprover, 403);
  if (str(doc.employeeId) === empId) throw new LeaveError(kind.msg.ownStep1, 403);
  const decision = body.decision === "returned" ? "returned" : body.decision === "approved" ? "approved" : null;
  if (!decision) throw new LeaveError("คำสั่งไม่ถูกต้อง", 400);
  if (doc.status !== "pending_approval") throw new LeaveError(kind.msg.alreadyActed, 409);
  const note = cleanNote(body.note, { required: decision === "returned" });
  const signature = kind.signature === false ? "" : await actorSignature(emp._id, body.signature);

  const at = new Date();
  const actor = { employeeId: emp._id, userId: oid(session.user.id), name: nameOf(emp), signature, note, at };
  const rev = doc.revision || 1;
  let set;
  let entry;
  if (decision === "approved" && kind.finalAtStep1) {
    // Round 53 (OT requests): the first approver's approval is final.
    set = { status: "approved", step1: { ...actor, role, decision }, step1Ack: null };
    entry = { action: "approved_step1", byUserId: actor.userId, at, note, revision: rev, step: 1 };
  } else if (decision === "approved") {
    // The other approver acknowledges — none when there is only one person.
    const otherId = role === "approver1" ? doc.approver2Id : doc.approver1Id;
    const other = otherId && str(otherId) !== empId ? await Employee.findById(otherId).select(EMPLOYEE_NAME_FIELDS).lean() : null;
    set = {
      status: "pending_hr",
      step1: { ...actor, role, decision },
      step1Ack: other ? { expectedBy: other._id, expectedRole: role === "approver1" ? "approver2" : "approver1", name: nameOf(other), at: null } : null,
    };
    entry = { action: "approved_step1", byUserId: actor.userId, at, note, revision: rev, step: 1 };
  } else {
    set = {
      status: "returned",
      step1: { ...actor, role, decision },
      returnInfo: { step: 1, byUserId: actor.userId, byName: actor.name, at, reason: note },
    };
    entry = { action: "returned", byUserId: actor.userId, at, note, revision: rev, step: 1 };
  }
  const next = await applyOnce(kind, doc, { status: "pending_approval" }, { $set: set, $push: { history: entry } }, revisionOf(body));
  const event = decision === "returned" ? "returned" : kind.finalAtStep1 ? "approved" : "step1_approved";
  await kind.notify(next, event, session);
  return next.toObject();
}

/** รับทราบ by the other approver. Allowed after HR; not once returned / cancelled. */
export async function acknowledge(kind, session, id, body = {}) {
  const doc = await loadDoc(kind, id);
  const { emp, empId } = await viewerOf(session);
  if (!empId || str(doc.step1Ack?.expectedBy) !== empId) throw new LeaveError(kind.msg.noAckTask, 403);
  if (doc.step1Ack?.at) throw new LeaveError(kind.msg.alreadyActed, 409);
  if (!ACK_OPEN_STATUSES.includes(doc.status)) throw new LeaveError(kind.msg.ackClosed, 409);
  const signature = await actorSignature(emp._id, body.signature);
  const at = new Date();
  const userId = oid(session.user.id);
  const next = await applyOnce(
    kind,
    doc,
    { status: { $in: ACK_OPEN_STATUSES }, "step1Ack.expectedBy": emp._id, "step1Ack.at": null },
    {
      $set: { "step1Ack.employeeId": emp._id, "step1Ack.userId": userId, "step1Ack.name": nameOf(emp), "step1Ack.signature": signature, "step1Ack.at": at },
      $push: { history: { action: "acknowledged", byUserId: userId, at, note: "", revision: doc.revision || 1 } },
    },
    revisionOf(body)
  );
  return next.toObject();
}

/** HR step: an HR signer only. decision: approved | returned. */
export async function decideHr(kind, session, id, body = {}) {
  const doc = await loadDoc(kind, id);
  const { emp, empId, signerIds, isSigner } = await viewerOf(session);
  if (!signerIds.length) throw new LeaveError(NO_HR_SIGNER, 403);
  if (!isSigner) throw new LeaveError("เฉพาะผู้ลงนามฝ่ายบุคคลที่กำหนดใน ตั้งค่าการลา ดำเนินการขั้นนี้ได้", 403);
  const self = hrSelfApproval({ actorEmpId: empId, ownerEmpId: doc.employeeId, signerIds });
  if (!self.allowed) throw new LeaveError(kind.msg.hrOwn, 403);
  const decision = body.decision === "returned" ? "returned" : body.decision === "approved" ? "approved" : null;
  if (!decision) throw new LeaveError("คำสั่งไม่ถูกต้อง", 400);
  if (doc.status !== "pending_hr") throw new LeaveError(kind.msg.alreadyActed, 409);
  const note = cleanNote(body.note, { required: decision === "returned" });
  const signature = await actorSignature(emp._id, body.signature);

  const at = new Date();
  const userId = oid(session.user.id);
  const hrStep = { employeeId: emp._id, userId, name: nameOf(emp), signature, note, at, role: "hr", decision, selfApproved: self.self && decision === "approved" };
  const set = decision === "approved"
    ? { status: "approved", hrStep, ...(kind.hrApprovedExtra ? await kind.hrApprovedExtra(doc) : {}) }
    : { status: "returned", hrStep, returnInfo: { step: 2, byUserId: userId, byName: hrStep.name, at, reason: note } };
  const entry = decision === "approved"
    ? { action: "approved_hr", byUserId: userId, at, note, revision: doc.revision || 1, step: 2, selfApproved: hrStep.selfApproved }
    : { action: "returned", byUserId: userId, at, note, revision: doc.revision || 1, step: 2 };
  const next = await applyOnce(kind, doc, { status: "pending_hr" }, { $set: set, $push: { history: entry } }, revisionOf(body));
  await kind.notify(next, decision === "approved" ? "hr_approved" : "returned", session);
  return next.toObject();
}

/* ── requester actions ──────────────────────────────────────── */

/**
 * Status, step 1 and history entries for a (re)submission. Auto-approve: step 1
 * recorded as done → pending_hr, or `approved` for a kind with finalAtStep1 (round 53).
 */
export function submissionState(action, userId, auto, revision, { finalAtStep1 = false } = {}) {
  const at = new Date();
  const history = [{ action, byUserId: userId, at, note: "", revision }];
  if (!auto) return { status: "pending_approval", step1: null, history };
  history.push({ action: "approved_step1", byUserId: null, at, note: "auto", revision });
  return { status: finalAtStep1 ? "approved" : "pending_hr", step1: { auto: true, at, note: "auto", name: "อนุมัติอัตโนมัติ" }, history };
}

/** The caller's own request (by linked employee) as a document, or a 404. */
export async function ownDoc(kind, session, id) {
  const lid = oid(id);
  const emp = await getOwnEmployee(session, "_id");
  const doc = lid && emp ? await kind.Model.findById(lid) : null;
  if (!doc || String(doc.employeeId) !== String(emp._id)) throw new LeaveError(kind.msg.notFound, 404);
  return doc;
}

/** Owner, before final approval: → cancelled, no approval needed. */
export async function withdraw(kind, session, id, { note = "" } = {}) {
  const doc = await ownDoc(kind, session, id);
  if (!WITHDRAWABLE_STATUSES.includes(doc.status)) throw new LeaveError(kind.msg.withdrawOnly, 409);
  doc.status = "cancelled";
  doc.withdrawnAt = new Date();
  doc.history.push({ action: "withdrawn", byUserId: session.user.id, at: doc.withdrawnAt, note: String(note || "").trim().slice(0, 500), revision: doc.revision || 1 });
  await doc.save();
  return doc.toObject();
}

/* ── the approval page (both kinds) ─────────────────────────── */

export const APPROVAL_TABS = ["approve", "acknowledge", "hr", "cancel", "done"];
/** Tabs that count toward the อนุมัติคำขอ badge. */
export const WAITING_TABS = ["approve", "acknowledge", "hr", "cancel"];

/** The query of one tab for the viewer — the same for every kind (same step fields). */
export function tabQuery(tab, v, userId) {
  const me = oid(v.empId);
  if (tab === "cancel") return v.isSigner ? { status: "cancel_requested" } : null;
  if (tab === "approve") return me ? { status: "pending_approval", $or: [{ approver1Id: me }, { approver2Id: me }], employeeId: { $ne: me } } : null;
  if (tab === "acknowledge") return me ? { status: { $in: ACK_OPEN_STATUSES }, "step1Ack.expectedBy": me, "step1Ack.at": null } : null;
  if (tab === "hr") return v.isSigner ? { status: "pending_hr" } : null;
  if (tab === "done") {
    const uid = oid(userId);
    return uid ? { history: { $elemMatch: { byUserId: uid, action: { $in: ACTED_ACTIONS } } } } : null;
  }
  return null;
}

const LIST_EMP_FIELDS = `_id ${EMPLOYEE_NAME_FIELDS} position department departmentId photoUrl photoCrop empAutoId`;

/** { [employeeId]: { name, position, department, code, photo } } for list cards and details. */
export async function employeesById(ids) {
  const emps = await Employee.find({ _id: { $in: ids } }).select(LIST_EMP_FIELDS).lean();
  const deptIds = emps.map((e) => e.departmentId).filter(Boolean);
  const codes = emps.map((e) => e.department).filter(Boolean);
  const depts = await Department.find({ $or: [{ _id: { $in: deptIds } }, { code: { $in: codes } }] }).select("_id code name").lean();
  const deptOf = (e) => depts.find((d) => (e.departmentId && str(d._id) === str(e.departmentId)) || (!e.departmentId && d.code === e.department));
  return new Map(
    emps.map((e) => [
      str(e._id),
      {
        _id: str(e._id),
        name: nameOf(e),
        position: (e.position || "").trim(),
        department: deptOf(e)?.name || e.department || "",
        code: e.empAutoId ? String(e.empAutoId) : "",
        photoUrl: e.photoUrl || null,
        photoCrop: normalizePhotoCrop(e.photoCrop),
      },
    ])
  );
}

/** The caller's role on a request for one tab (the chip on the card). */
export function roleOn(tab, doc, v, userId) {
  if (tab === "approve") return step1RoleOf(doc, v.empId);
  if (tab === "acknowledge") return "acknowledger";
  if (tab === "hr" || tab === "cancel") return "hr";
  const mine = (doc.history || []).filter((h) => str(h.byUserId) === str(userId) && ACTED_ACTIONS.includes(h.action)).pop();
  if (!mine) return null;
  if (mine.action === "acknowledged") return "acknowledger";
  if (mine.action === "approved_hr" || (mine.action === "returned" && mine.step === 2)) return "hr";
  return step1RoleOf(doc, v.empId) || "approver1";
}

export function submittedAt(doc) {
  const subs = (doc.history || []).filter((h) => h.action === "submitted" || h.action === "resubmitted");
  return subs.length ? subs[subs.length - 1].at : doc.createdAt;
}

/** A step for the detail panel. */
export const stepOut = (s) =>
  s
    ? {
        name: s.name || "",
        role: s.role || null,
        decision: s.decision || null,
        at: iso(s.at),
        note: s.note || "",
        auto: !!s.auto,
        selfApproved: !!s.selfApproved,
        expectedName: s.expectedBy ? s.name || "" : "",
        expectedRole: s.expectedRole || null,
        done: !!s.at && !!s.employeeId,
      }
    : null;

/** Has the caller a role on this request (approver, acknowledger, HR signer, or acted before)? */
export function namedOn(session, doc, v) {
  if (step1RoleOf(doc, v.empId)) return true;
  if (v.empId && str(doc.step1Ack?.expectedBy) === v.empId) return true;
  if (v.isSigner) return true;
  return (doc.history || []).some((h) => str(h.byUserId) === str(session.user.id) && ACTED_ACTIONS.includes(h.action));
}

/** The step actions the caller has on this request (cancel decisions are leave-only, added by the leave detail). */
export function stepActions(doc, v) {
  const role = step1RoleOf(doc, v.empId);
  const ackOpen = !!v.empId && str(doc.step1Ack?.expectedBy) === v.empId && !doc.step1Ack?.at && ACK_OPEN_STATUSES.includes(doc.status);
  const self = v.isSigner ? hrSelfApproval({ actorEmpId: v.empId, ownerEmpId: doc.employeeId, signerIds: v.signerIds }) : { allowed: false, self: false };
  return {
    self,
    actions: {
      step1: doc.status === "pending_approval" && !!role && str(doc.employeeId) !== v.empId ? role : null,
      acknowledge: ackOpen,
      hr: doc.status === "pending_hr" && v.isSigner && self.allowed,
      hrSelf: doc.status === "pending_hr" && v.isSigner && self.allowed && self.self,
    },
  };
}

/** HR signer names (the stepper's HR line). */
export async function signerNames(signerIds) {
  const signers = await Employee.find({ _id: { $in: signerIds } }).select(EMPLOYEE_NAME_FIELDS).lean();
  return signers.map(nameOf);
}
