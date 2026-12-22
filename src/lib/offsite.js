import "server-only";
import mongoose from "mongoose";
import OffsiteRequest from "@/models/OffsiteRequest";
import EmployeeSignature from "@/models/EmployeeSignature";
import Employee from "@/models/Employee";
import Department from "@/models/Department";
import Counter from "@/models/Counter";
import { getOwnEmployee } from "@/lib/rbac/scopeQueries";
import { canAccess } from "@/lib/rbac/access";
import { notifyTransitions } from "@/lib/offsiteNotify";
import { HEAD_FIELDS } from "@/lib/hod";
import { EMPLOYEE_NAME_FIELDS, employeeDisplayName, employeeFullNameTh } from "@/lib/employeeName";
import { signaturePngError } from "@/lib/signaturePng";
import { keyToDate } from "@/lib/leave/countLeave";
import {
  ACTIVE_APPROVAL_STATUSES,
  AMEND_REASON_MAX,
  AMEND_STALE_MESSAGE,
  AMEND_STATUSES,
  amendNeedsResign,
  amendReasonRequired,
  canAmendRequest,
  changeSummaryLines,
  diffAmend,
  MEMBER_STATUS_LABELS,
  OFFSITE_STEP_DEPT_CODES,
  OFFSITE_STALE_MESSAGE,
  SELF_APPROVAL_LABEL,
  STATUS_LABELS,
  activeStepOf,
  allowanceNeedsAmount,
  detailsKey,
  normalizeTravelModes,
  offsiteVersion,
  parseWorkDate,
  progressOf,
  validateHrSummary,
  validateOffsiteInput,
  workDateInput,
} from "@/lib/offsiteRules";

/**
 * Off-site work requests — the ONE write path. Every action checks who the
 * caller is, checks the status machine (an illegal transition is a 409) and
 * appends to `events`. Callers must have called dbConnect() first.
 *
 *   draft ──send──▶ inviting ──all accepted──▶ members_ready ──step 1──▶ in_approval
 *     ▲               │ any decline                                  step 2 (AC head)
 *     │               ▼                                              step 3 (HR head + HR section)
 *     └─(edit)── returned ◀──────────── reject at step 2 / 3 ───────────┘   └─▶ approved
 *   anything before approved ──cancel──▶ cancelled
 *
 * Step 1 is signed by the team leader (`leader`, always a member). A creator
 * who is the leader is auto-accepted on send; any other creator is invited
 * and accepts like every member. The creator alone edits, sends and cancels.
 *
 * Resend after a return (sendInvitations):
 *   - member set changed → new members invited; every step that had moved
 *     becomes needs_resign (step 1 included) and signs afresh in order;
 *   - members unchanged  → approved steps become needs_reconfirm; the
 *     rejecting step signs afresh. Step 1: a creator who leads reconfirms by
 *     the resend itself; any other leader reconfirms it (reconfirmStep1)
 *     before step 2 activates;
 *   - leader changed (members unchanged) → as above, except step 1, which
 *     the new leader signs afresh.
 *
 * Head lookup is injectable: write functions take `opts.resolveHead(code)`
 * (default resolveDepartmentHead). The app never passes it; it exists so a
 * node test can approve as test employees instead of the real heads.
 */

/** Thrown for refused actions; `status` is the HTTP status, `extra` goes into the JSON body. */
export class OffsiteError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/** Which statuses each action may start from. */
const ALLOWED_FROM = {
  update: ["draft", "returned"],
  send: ["draft", "returned"],
  respond: ["inviting"],
  submit: ["members_ready"],
  decide: ["in_approval"], // approve / reject / reconfirm / HR section
  cancel: ["draft", "inviting", "members_ready", "in_approval", "returned"],
};

/** Department whose head signs each step. */
const STEP_DEPT = OFFSITE_STEP_DEPT_CODES;
const STEP_DEPT_LABEL = { 2: "ฝ่ายบัญชี", 3: "ฝ่ายบุคคล" };

const VIEWER_FIELDS = `_id ${EMPLOYEE_NAME_FIELDS} position department departmentId userId`;
const LIST_PROJECTION = "-members.signature -approvals.signature -events -returnSnapshot";
const SNAPSHOT_FIELDS = ["jobName", "workDate", "startTime", "endTime", "description", "placeName", "address", "travelMode", "note", "leader"];

const str = (v) => (v == null ? "" : String(v));
const clean = (v) => (typeof v === "string" ? v.trim() : "");
const nameOf = (emp) => employeeFullNameTh(emp) || employeeDisplayName(emp);
const stepOf = (doc, n) => doc.approvals.find((a) => a.step === n);

/**
 * 409 for an action that no longer fits the request as it is now (someone
 * else acted first). `stale: true` tells the page to reload its data.
 */
const stale = (message) => new OffsiteError(message, 409, { stale: true });

function assertFrom(doc, action) {
  if (!ALLOWED_FROM[action].includes(doc.status)) {
    throw stale(`ทำรายการนี้ไม่ได้ในสถานะปัจจุบัน (${STATUS_LABELS[doc.status] || doc.status})`);
  }
}

/**
 * The page sends the revision it shows; after a return + resend (a new
 * revision, possibly with new details) an action taken on the old page is
 * refused instead of applying to content the person has not seen.
 */
function assertRevision(doc, revision) {
  if (revision != null && revision !== "" && Number(revision) !== Number(doc.revision || 0)) throw stale(OFFSITE_STALE_MESSAGE);
}

/** `extra`: { byName, lines, reason } on amend events (round 46). */
function addEvent(doc, session, type, detail = "", extra = {}) {
  const by = mongoose.isValidObjectId(session?.user?.id) ? session.user.id : null;
  doc.events.push({ at: new Date(), by, type, detail, ...extra });
}

/**
 * Save, then notify: the events this action appended (since loadOwn marked
 * the count) go to lib/offsiteNotify.js — only after the write succeeded.
 */
async function save(doc, session) {
  const mark = doc.$locals.eventMark ?? doc.events.length;
  try {
    await doc.save();
  } catch (e) {
    if (e instanceof mongoose.Error.VersionError) {
      throw stale("คำขอนี้ถูกเปลี่ยนแปลงพร้อมกัน กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง");
    }
    throw e;
  }
  await notifyTransitions(doc, doc.events.slice(mark), session);
  doc.$locals.eventMark = doc.events.length;
  return doc;
}

function requireReason(reason, what) {
  const why = clean(reason);
  if (!why) throw new OffsiteError(`กรุณาระบุเหตุผลที่${what}`, 400, { errors: { reason: `กรุณาระบุเหตุผลที่${what}` } });
  if (why.length > 500) throw new OffsiteError("เหตุผลยาวเกิน 500 ตัวอักษร", 400, { errors: { reason: "เหตุผลยาวเกิน 500 ตัวอักษร" } });
  return why;
}

/** The caller's own employee (with name/position fields); 403 for an unlinked account. */
export async function viewerEmployee(session) {
  const emp = await getOwnEmployee(session, VIEWER_FIELDS);
  if (!emp) throw new OffsiteError("บัญชีนี้ยังไม่ได้ผูกกับข้อมูลพนักงาน", 403);
  return emp;
}

/* ── signatures ─────────────────────────────────────────────── */

/** The PNG data URL if it is an acceptable signature (lib/signaturePng.js), else an OffsiteError (400). */
export function validateSignaturePng(png) {
  const error = signaturePngError(png);
  if (error) throw new OffsiteError(error, 400);
  return png;
}

/** { png, updatedAt } of an employee's saved signature, or null. */
export async function getSignature(employeeId) {
  const sig = await EmployeeSignature.findOne({ employee: employeeId }).select("png updatedAt").lean();
  return sig ? { png: sig.png, updatedAt: sig.updatedAt } : null;
}

export async function saveSignature(employeeId, png) {
  const valid = validateSignaturePng(png);
  const sig = await EmployeeSignature.findOneAndUpdate(
    { employee: employeeId },
    { $set: { png: valid } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  return { png: sig.png, updatedAt: sig.updatedAt };
}

async function requireSignature(employeeId) {
  const sig = await getSignature(employeeId);
  if (!sig?.png) {
    throw new OffsiteError("ยังไม่มีลายเซ็นที่บันทึกไว้ — กรุณาวาดและบันทึกลายเซ็นก่อน", 400, { needSignature: true });
  }
  return sig.png;
}

/* ── heads ─────────────────────────────────────────────────── */

/**
 * Default head lookup: Department(code).headOfDepartment, who must have a
 * login account. No guessing — a missing department, head or account is a
 * 409 naming the problem. Returns the head employee (HEAD_FIELDS).
 */
export async function resolveDepartmentHead(code) {
  const dept = await Department.findOne({ code })
    .select("_id code name headOfDepartment")
    .populate("headOfDepartment", HEAD_FIELDS)
    .lean();
  if (!dept) throw new OffsiteError(`ไม่พบแผนกรหัส ${code} ในระบบ — กรุณาติดต่อผู้ดูแลระบบ`, 409);
  const head = dept.headOfDepartment;
  if (!head) throw new OffsiteError(`แผนก${dept.name}ยังไม่ได้กำหนดหัวหน้าแผนก จึงส่งต่อเพื่ออนุมัติไม่ได้ — กรุณาแจ้ง HR ให้กำหนดหัวหน้าแผนกก่อน`, 409);
  if (!head.userId) {
    throw new OffsiteError(`หัวหน้าแผนก${dept.name} (${nameOf(head)}) ยังไม่มีบัญชีผู้ใช้ในระบบ จึงลงนามไม่ได้ — กรุณาแจ้ง HR`, 409);
  }
  return head;
}

async function headForStep(n, resolveHead) {
  const head = await resolveHead(STEP_DEPT[n]);
  if (!head?._id) throw new OffsiteError(`ไม่พบหัวหน้า${STEP_DEPT_LABEL[n]}ที่มีบัญชีผู้ใช้ — ส่งต่อเพื่ออนุมัติไม่ได้`, 409);
  return head;
}

const withDefaults = (opts = {}) => ({ resolveHead: opts.resolveHead || resolveDepartmentHead });

/* ── helpers ────────────────────────────────────────────────── */

/** OS-<พ.ศ.>-0001, numbered per Buddhist year (Counter `offsite-<year>`). */
async function nextDocNo() {
  const year = Number(new Date().toLocaleString("en-US", { timeZone: "Asia/Bangkok", year: "numeric" })) + 543;
  const counter = await Counter.findByIdAndUpdate(`offsite-${year}`, { $inc: { seq: 1 } }, { upsert: true, new: true }).lean();
  return `OS-${year}-${String(counter.seq).padStart(4, "0")}`;
}

async function creatorSnapshot(emp) {
  let deptName = "";
  if (emp.departmentId) {
    const dept = await Department.findById(emp.departmentId).select("name").lean();
    deptName = dept?.name || "";
  }
  return {
    creatorNameTh: nameOf(emp),
    creatorPosition: emp.position || "",
    creatorDepartment: deptName || emp.department || "",
  };
}

/** Form input → validated plain fields (400 with field errors). */
function readInput(input, creatorId) {
  const { errors, memberErrors } = validateOffsiteInput(input, { creatorId });
  if (Object.keys(errors).length) {
    throw new OffsiteError("กรุณากรอกข้อมูลให้ครบถ้วน", 400, { errors, memberErrors });
  }
  return {
    jobName: clean(input.jobName),
    workDate: parseWorkDate(input.workDate),
    startTime: clean(input.startTime),
    endTime: clean(input.endTime),
    description: clean(input.description),
    placeName: clean(input.placeName),
    address: clean(input.address),
    travelMode: normalizeTravelModes(input.travelMode),
    note: clean(input.note),
  };
}

/**
 * Members from the (validated) form, creator first. Existing entries keep
 * their answer; an accepted member whose duty changed must accept again (a
 * creator who leads is re-accepted automatically on send).
 */
async function buildMembers(inputMembers, creator, existing = []) {
  const wanted = new Map([[str(creator._id), ""]]); // creator first
  for (const m of inputMembers || []) {
    const id = str(m?.employee);
    if (!mongoose.isValidObjectId(id)) throw new OffsiteError("รหัสพนักงานไม่ถูกต้อง", 400);
    wanted.set(id, clean(m?.duty));
  }

  const ids = [...wanted.keys()];
  const emps = await Employee.find({ _id: { $in: ids } }).select(`_id ${EMPLOYEE_NAME_FIELDS}`).lean();
  if (emps.length !== ids.length) throw new OffsiteError("ไม่พบพนักงานบางคนที่เลือก", 400, { errors: { members: "ไม่พบพนักงานบางคนที่เลือก" } });
  const byId = new Map(emps.map((e) => [str(e._id), e]));
  const old = new Map(existing.map((m) => [str(m.employee), m.toObject ? m.toObject() : m]));

  return ids.map((id) => {
    const duty = wanted.get(id);
    const prev = old.get(id);
    const base = { employee: id, nameSnapshot: nameOf(byId.get(id)), duty };
    if (!prev) return { ...base, status: "invited", signature: "", respondedAt: null, declineReason: "", invitedInRevision: null };
    if (prev.status === "accepted" && prev.duty !== duty) {
      return { ...base, status: "invited", signature: "", respondedAt: null, declineReason: "", invitedInRevision: null };
    }
    return { ...prev, ...base };
  });
}

/** Is this employee the creator or a member of the request? */
function inRequest(doc, empId) {
  const me = str(empId);
  return str(doc.createdBy) === me || (doc.members || []).some((m) => str(m.employee) === me);
}

/** HR-wide read (offsite_hr) or superadmin: every request except drafts (superadmin: drafts too). */
export function hasHrView(user) {
  return user?.isSuperadmin === true || canAccess(user, "offsite_hr");
}

function canRead(doc, empId, user) {
  if (user?.isSuperadmin === true) return true;
  // offsite_hr reads everything but drafts; reading grants no actions.
  if (canAccess(user, "offsite_hr") && doc.status !== "draft") return true;
  const me = str(empId);
  if (!me) return false;
  if (inRequest(doc, me)) return true;
  if ((doc.pastApprovers || []).some((id) => str(id) === me)) return true;
  return (doc.approvals || []).some((a) => str(a.approver) === me);
}

/**
 * The request and the caller's employee. `readOnly` lets an HR-view holder
 * without a linked employee read (emp = null); every write needs an employee.
 */
async function loadOwn(session, id, { readOnly = false } = {}) {
  if (!mongoose.isValidObjectId(id)) throw new OffsiteError("ไม่พบคำขอ", 404);
  const [doc, emp] = await Promise.all([OffsiteRequest.findById(id), getOwnEmployee(session, VIEWER_FIELDS)]);
  if (!emp && !(readOnly && hasHrView(session.user))) throw new OffsiteError("บัญชีนี้ยังไม่ได้ผูกกับข้อมูลพนักงาน", 403);
  if (!doc) throw new OffsiteError("ไม่พบคำขอ", 404);
  if (!canRead(doc, emp?._id, session.user)) throw new OffsiteError("ไม่มีสิทธิ์เข้าถึงคำขอนี้", 403);
  doc.$locals.eventMark = doc.events.length; // save() notifies only what this action adds
  return { doc, emp, isCreator: !!emp && str(doc.createdBy) === str(emp._id) };
}

function isLeader(doc, empId) {
  return !!empId && str(doc.leader) === str(empId);
}

function requireCreator(isCreator) {
  if (!isCreator) throw new OffsiteError("เฉพาะผู้สร้างคำขอเท่านั้นที่ทำรายการนี้ได้", 403);
}

function allAccepted(doc) {
  return doc.members.length > 0 && doc.members.every((m) => m.status === "accepted");
}

function addPastApprover(doc, empId) {
  if (!doc.pastApprovers.some((id) => str(id) === str(empId))) doc.pastApprovers.push(empId);
}

/* ── returns & resubmits ───────────────────────────────────── */

/** Details + members as they are now, kept while the request is returned. */
function takeSnapshot(doc) {
  const r = doc.toObject();
  const value = (k) => {
    if (k === "workDate") return workDateInput(r.workDate);
    if (k === "leader") return str(r.leader);
    // Compared as text (diffSnapshot), so an old single value equals the same one in an array.
    if (k === "travelMode") return normalizeTravelModes(r.travelMode);
    return r[k] ?? "";
  };
  const details = Object.fromEntries(SNAPSHOT_FIELDS.map((k) => [k, value(k)]));
  return {
    revision: r.revision,
    details,
    members: r.members.map((m) => ({ employee: str(m.employee), nameSnapshot: m.nameSnapshot, duty: m.duty })),
  };
}

function markReturned(doc, session, { step, byName, reason }) {
  doc.status = "returned";
  doc.resign = null; // an amend's re-sign round ends here; the resend flow takes over
  doc.returnInfo = { at: new Date(), step, byName, reason, revision: doc.revision };
  doc.returnSnapshot = takeSnapshot(doc);
  addEvent(doc, session, "returned", step ? `ขั้นที่ ${step}: ${reason}` : reason);
}

/**
 * What changed since the snapshot: { fields, membersAdded, membersRemoved,
 * memberSetChanged, leaderChange? { from, to } (names) }.
 */
function diffSnapshot(snapshot, doc) {
  const now = takeSnapshot(doc);
  const fields = SNAPSHOT_FIELDS.filter((k) => str(snapshot.details?.[k]) !== str(now.details[k]));
  const before = new Map((snapshot.members || []).map((m) => [m.employee, m]));
  const after = new Map(now.members.map((m) => [m.employee, m]));
  const membersAdded = now.members.filter((m) => !before.has(m.employee)).map((m) => m.nameSnapshot);
  const membersRemoved = (snapshot.members || []).filter((m) => !after.has(m.employee)).map((m) => m.nameSnapshot);
  if (now.members.some((m) => before.has(m.employee) && clean(before.get(m.employee).duty) !== clean(m.duty))) fields.push("duties");
  const leaderChange = fields.includes("leader")
    ? { from: before.get(str(snapshot.details?.leader))?.nameSnapshot || "", to: after.get(now.details.leader)?.nameSnapshot || "" }
    : undefined;
  return { fields, membersAdded, membersRemoved, memberSetChanged: membersAdded.length > 0 || membersRemoved.length > 0, leaderChange };
}

const clearSign = { signature: "", signedAt: null, confirmedAt: null, reason: "", selfApproval: false };

/**
 * Approval steps on a resend after a return (see the header comment).
 * Steps that never moved ("waiting") stay waiting.
 */
function resetApprovals(doc, memberSetChanged, now) {
  const creatorLeads = str(doc.leader) === str(doc.createdBy);
  for (const a of doc.approvals) {
    if (a.status === "waiting") continue;
    if (memberSetChanged) {
      a.set({ status: "needs_resign", ...clearSign });
    } else if (a.status === "approved") {
      if (a.step === 1 && creatorLeads) a.confirmedAt = now; // the creator's resend reconfirms it
      else a.status = "needs_reconfirm"; // signature kept
    } else if (a.status === "rejected" || a.status === "pending") {
      a.set({ status: "needs_resign", ...clearSign });
    }
  }
}

/**
 * Step 1 belongs to the team leader: point it at `doc.leader` (name from the
 * member list). A step 1 already signed (approved, or awaiting the leader's
 * reconfirm) stays as it is — unless `resign` and the leader changed, when
 * the new leader signs afresh (needs_resign). Returns true when that happened.
 */
function pointStep1AtLeader(doc, { resign = false } = {}) {
  const a = stepOf(doc, 1);
  const leaderId = str(doc.leader);
  const name = doc.members.find((m) => str(m.employee) === leaderId)?.nameSnapshot || "";
  if (a.status === "approved" || a.status === "needs_reconfirm") {
    if (!resign || str(a.approver) === leaderId) return false;
    a.set({ role: "leader", approver: doc.leader, approverName: name, status: "needs_resign", ...clearSign });
    return true;
  }
  a.set({ role: "leader", approver: doc.leader || null, approverName: name });
  return false;
}

/**
 * Move to the next step after step 1 / an approval / a reconfirm: the first
 * step (2, 3) not approved becomes active — a needs_reconfirm step keeps its
 * approver; any other resolves its head now and becomes pending. None left
 * → the request is approved. Throws 409 (nothing saved) when a head cannot
 * be resolved.
 */
async function activateNext(doc, session, { resolveHead }) {
  for (const n of [2, 3]) {
    const a = stepOf(doc, n);
    if (a.status === "approved") continue;
    doc.status = "in_approval";
    if (a.status === "needs_reconfirm") {
      addEvent(doc, session, `step${n}_reconfirm_pending`, a.approverName);
      return;
    }
    const head = await headForStep(n, resolveHead);
    a.set({ approver: head._id, approverName: nameOf(head), status: "pending", ...clearSign });
    addEvent(doc, session, `step${n}_pending`, nameOf(head));
    return;
  }
  doc.status = "approved";
  doc.resign = null; // an amend's re-sign round is complete
  addEvent(doc, session, "approved");
}

/** Everyone has accepted: step 1 still to sign → members_ready, else on to steps 2–3. */
async function afterMembersAccepted(doc, session, opts) {
  if (stepOf(doc, 1).status === "approved") {
    await activateNext(doc, session, opts);
  } else {
    doc.status = "members_ready";
    addEvent(doc, session, "members_ready");
  }
}

/* ── serialization ─────────────────────────────────────────── */

function serialize(doc) {
  const r = { ...(doc.toObject ? doc.toObject() : doc) };
  delete r.returnSnapshot; // internal
  return {
    ...r,
    _id: str(r._id),
    docNo: r.docNo || null,
    createdBy: str(r.createdBy),
    createdByUser: str(r.createdByUser),
    leader: r.leader ? str(r.leader) : null,
    members: (r.members || []).map((m) => ({ ...m, employee: str(m.employee) })),
    approvals: (r.approvals || []).map((a) => ({ ...a, approver: a.approver ? str(a.approver) : null })),
    pastApprovers: (r.pastApprovers || []).map(str),
    events: (r.events || []).map((e) => ({ ...e, by: e.by ? str(e.by) : null })),
    progress: progressOf(r),
    activeStep: activeStepOf(r),
  };
}

function viewerFlags(doc, empId, isCreator, user) {
  const me = str(empId);
  const mine = doc.members.find((m) => str(m.employee) === me) || null;
  const active = activeStepOf(doc);
  const a = active ? stepOf(doc, active) : null;
  const isActiveApprover = !!a && str(a.approver) === me;
  const leads = isLeader(doc, me);
  return {
    employeeId: me,
    isCreator,
    isLeader: leads,
    inRequest: inRequest(doc, me),
    memberStatus: mine?.status || null,
    canEdit: isCreator && ALLOWED_FROM.update.includes(doc.status),
    canSend: isCreator && ALLOWED_FROM.send.includes(doc.status),
    // A creator who leads is auto-accepted; any other creator answers like a member.
    canRespond: !(isCreator && leads) && doc.status === "inviting" && mine?.status === "invited",
    canSubmit: leads && doc.status === "members_ready" && stepOf(doc, 1).status !== "needs_reconfirm",
    canReconfirmStep1: leads && doc.status === "members_ready" && stepOf(doc, 1).status === "needs_reconfirm",
    // The creator never declines their own invitation (they edit or cancel instead).
    canDecline: !isCreator,
    canCancel: isCreator && ALLOWED_FROM.cancel.includes(doc.status),
    activeStep: active,
    canApprove: isActiveApprover && a.status === "pending",
    canReconfirm: isActiveApprover && a.status === "needs_reconfirm",
    canReject: isActiveApprover,
    canEditHr: isActiveApprover && active === 3 && a.status === "pending",
    // Printable form: the creator, offsite_hr holders, superadmin.
    canPrint: isCreator || (hasHrView(user) && doc.status !== "draft") || user?.isSuperadmin === true,
    // Amend a sent request (round 46): the creator, HR, superadmin; AMEND_STATUSES only.
    canAmend: amendAllowed(doc, isCreator, user),
    // C1: travel changed after HR chose the allowance — shown to HR only.
    travelReview: !!doc.travelReviewAt && hasHrView(user),
  };
}

/** C0 / §2: may this caller amend the request (creator, offsite_hr, superadmin; AMEND_STATUSES)? */
function amendAllowed(doc, isCreator, user) {
  return canAmendRequest({ status: doc.status, isCreator, isHr: canAccess(user, "offsite_hr"), isSuperadmin: user?.isSuperadmin === true });
}

// `user` is session.user; every caller passes it (writes run with a session).
function result(doc, emp, isCreator, user) {
  return { request: serialize(doc), viewer: viewerFlags(doc, emp?._id, isCreator, user) };
}

/* ── reads ─────────────────────────────────────────────────── */

export async function getRequest(session, id) {
  const { doc, emp, isCreator } = await loadOwn(session, id, { readOnly: true });
  return result(doc, emp, isCreator, session.user);
}

/**
 * { version } of one request for the page's change check — the same access
 * answers as getRequest (404 / 403 in the same order), from a projection only.
 */
export async function getRequestVersion(session, id) {
  if (!mongoose.isValidObjectId(id)) throw new OffsiteError("ไม่พบคำขอ", 404);
  const [doc, emp] = await Promise.all([
    OffsiteRequest.findById(id).select("status updatedAt createdBy members.employee pastApprovers approvals.approver").lean(),
    getOwnEmployee(session, "_id"),
  ]);
  if (!emp && !hasHrView(session.user)) throw new OffsiteError("บัญชีนี้ยังไม่ได้ผูกกับข้อมูลพนักงาน", 403);
  if (!doc) throw new OffsiteError("ไม่พบคำขอ", 404);
  if (!canRead(doc, emp?._id, session.user)) throw new OffsiteError("ไม่มีสิทธิ์เข้าถึงคำขอนี้", 403);
  return { version: offsiteVersion(doc) };
}

/** "count:maxUpdatedAt" of a query — changes when an item joins, leaves or changes. */
async function queryVersion(query) {
  const [agg] = await OffsiteRequest.aggregate([{ $match: query }, { $group: { _id: null, n: { $sum: 1 }, last: { $max: "$updatedAt" } } }]);
  return agg ? `${agg.n}:${new Date(agg.last).toISOString()}` : "0:";
}

/**
 * One combined version for what a list page shows. `scope`: a box of
 * listRequests (with the tab badges, so a new invite shows on any tab),
 * "history" (my approved work), or "all" (the HR-wide list; the route checks
 * offsite_hr).
 */
export async function listVersion(session, scope = "mine") {
  if (scope === "all") return { version: await queryVersion({ status: { $ne: "draft" } }) };
  const emp = await viewerEmployee(session);
  const me = emp._id;
  const shown =
    scope === "history"
      ? { status: "approved", "members.employee": me }
      : { invites: invitesMatch(me), member: { "members.employee": me, createdBy: { $ne: me } }, approvals: activeApprovalMatch(me), approved_by_me: { pastApprovers: me } }[scope] || { createdBy: me };
  const parts = await Promise.all([queryVersion(shown), queryVersion(invitesMatch(me)), queryVersion(activeApprovalMatch(me))]);
  return { version: parts.join("|") };
}

/**
 * The printable form ("แบบฟอร์มการเบิกเบี้ยเลี้ยงการทำงานนอกสถานที่"): the
 * creator, offsite_hr holders (not drafts) and superadmin. Members and
 * approvers use the detail page — 403 here.
 */
export async function getPrintable(session, id) {
  const { doc, isCreator } = await loadOwn(session, id, { readOnly: true });
  const user = session.user;
  if (!(isCreator || user?.isSuperadmin === true || (canAccess(user, "offsite_hr") && doc.status !== "draft"))) {
    throw new OffsiteError("เฉพาะผู้สร้างคำขอและฝ่ายบุคคลเท่านั้นที่พิมพ์แบบฟอร์มได้", 403);
  }
  return serialize(doc);
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The query of the HR-wide list (round 55) — the page (listAllRequests) and
 * the Excel export (offsiteExportData) both use it. `f`: readOffsiteAllFilters
 * (offsiteRules.js). Every status but draft. Filters: status, the period
 * (workDate within from–to; ทั้งหมด = no limit), department (creator's
 * department snapshot), q (docNo, job name, creator / member names — Thai
 * from the snapshots, English and nicknames via the Employee name fields;
 * every word must match).
 */
export async function offsiteAllQuery(f) {
  const and = [{ status: { $ne: "draft" } }];
  if (f.status && f.status !== "draft") and.push({ status: f.status });
  if (f.period?.range) and.push({ workDate: { $gte: keyToDate(f.period.range.from), $lte: keyToDate(f.period.range.to) } });
  if (clean(f.department)) and.push({ creatorDepartment: clean(f.department) });
  for (const word of clean(f.q).split(/\s+/).filter(Boolean).slice(0, 5)) {
    const rx = new RegExp(escapeRegex(word), "i");
    const empIds = (
      await Employee.find({ $or: [{ firstName: rx }, { lastName: rx }, { firstNameTh: rx }, { lastNameTh: rx }, { nickName: rx }] })
        .select("_id")
        .limit(500)
        .lean()
    ).map((e) => e._id);
    and.push({
      $or: [{ docNo: rx }, { jobName: rx }, { creatorNameTh: rx }, { "members.nameSnapshot": rx }, ...(empIds.length ? [{ "members.employee": { $in: empIds } }] : [])],
    });
  }
  return { $and: and };
}

const ALL_SORT = { workDate: -1, createdAt: -1 };

/** HR-wide list (offsite_hr; the route guards it): one page of rows, newest work date first. */
export async function listAllRequests(f, { pageSize = 20 } = {}) {
  const query = await offsiteAllQuery(f);
  const size = Math.min(Math.max(Number(pageSize) || 20, 1), 100);
  const total = await OffsiteRequest.countDocuments(query);
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(Number(f.page) || 1, 1), pages);
  const [docs, departments] = await Promise.all([
    OffsiteRequest.find(query).select(LIST_PROJECTION).sort(ALL_SORT).skip((current - 1) * size).limit(size).lean(),
    OffsiteRequest.distinct("creatorDepartment", { status: { $ne: "draft" } }),
  ]);
  return {
    total,
    page: current,
    pageSize: size,
    departments: departments.filter(Boolean).sort(),
    items: docs.map((d) => ({
      _id: str(d._id),
      docNo: d.docNo || null,
      jobName: d.jobName,
      workDate: d.workDate,
      creatorNameTh: d.creatorNameTh,
      creatorDepartment: d.creatorDepartment,
      memberCount: (d.members || []).length,
      status: d.status,
      activeStep: activeStepOf(d),
      progress: progressOf(d),
    })),
  };
}

/**
 * The Excel export (round 55): EVERY request matching the list's filters
 * (same query, same order), with its members. No signatures, no events.
 */
export async function offsiteExportData(f) {
  const query = await offsiteAllQuery(f);
  const docs = await OffsiteRequest.find(query).select(LIST_PROJECTION).sort(ALL_SORT).lean();
  return docs.map((d) => {
    const leader = (d.members || []).find((m) => d.leader && str(m.employee) === str(d.leader));
    return {
      docNo: d.docNo || "",
      jobName: d.jobName,
      workDate: d.workDate,
      startTime: d.startTime || "",
      endTime: d.endTime || "",
      placeName: d.placeName || "",
      creatorNameTh: d.creatorNameTh || "",
      creatorDepartment: d.creatorDepartment || "",
      leaderName: leader?.nameSnapshot || "",
      memberCount: (d.members || []).length,
      status: d.status,
      progress: progressOf(d),
      hrSummary: d.hrSummary || null,
      members: (d.members || []).map((m) => ({ name: m.nameSnapshot || "", duty: m.duty || "", status: m.status })),
    };
  });
}

/**
 * Approved off-site work of one employee (as a member — the creator is one),
 * for a Gregorian `year` (null = the latest year with history). Rows use the
 * member's stored nameSnapshot / duty. Also returns the years available.
 */
export async function listHistory(employeeId, year = null) {
  if (!mongoose.isValidObjectId(employeeId)) throw new OffsiteError("รหัสพนักงานไม่ถูกต้อง", 400);
  const base = { status: "approved", "members.employee": new mongoose.Types.ObjectId(String(employeeId)) };
  const years = (
    await OffsiteRequest.aggregate([{ $match: base }, { $group: { _id: { $year: "$workDate" } } }, { $sort: { _id: -1 } }])
  ).map((y) => y._id);
  const y = Number(year) || years[0] || new Date().getUTCFullYear();
  const docs = await OffsiteRequest.find({ ...base, workDate: { $gte: new Date(Date.UTC(y, 0, 1)), $lt: new Date(Date.UTC(y + 1, 0, 1)) } })
    .select("docNo jobName workDate startTime endTime placeName leader members.employee members.nameSnapshot members.duty")
    .sort({ workDate: -1 })
    .lean();
  return {
    year: y,
    years: years.includes(y) ? years : [y, ...years].sort((a, b) => b - a),
    items: docs.map((d) => {
      const m = d.members.find((x) => str(x.employee) === str(employeeId));
      return {
        _id: str(d._id),
        docNo: d.docNo,
        jobName: d.jobName,
        workDate: d.workDate,
        startTime: d.startTime,
        endTime: d.endTime,
        placeName: d.placeName,
        nameSnapshot: m?.nameSnapshot || "",
        duty: m?.duty || "",
        isLeader: str(d.leader) === str(employeeId),
      };
    }),
  };
}

// Waiting for my signature: step 2/3 is mine, or I lead a members_ready request (step 1).
const activeApprovalMatch = (me) => ({
  $or: [
    { status: "in_approval", approvals: { $elemMatch: { step: { $gte: 2 }, approver: me, status: { $in: ACTIVE_APPROVAL_STATUSES } } } },
    { status: "members_ready", leader: me },
  ],
});
// A creator who leads is accepted on send, so a creator still "invited" is not the leader.
const invitesMatch = (me) => ({ status: "inviting", members: { $elemMatch: { employee: me, status: "invited" } } });

/**
 * The caller's lists. `box`: "mine" (created by me), "invites" (waiting for
 * my answer), "member" (requests I am on, created by someone else),
 * "approvals" (the active step is mine, step 1 included), "approved_by_me"
 * (I approved or rejected a step at some point).
 */
export async function listRequests(session, box = "mine") {
  const emp = await viewerEmployee(session);
  const me = emp._id;
  const query =
    {
      invites: invitesMatch(me),
      member: { "members.employee": me, createdBy: { $ne: me } },
      approvals: activeApprovalMatch(me),
      approved_by_me: { pastApprovers: me },
    }[box] || { createdBy: me };
  const docs = await OffsiteRequest.find(query).select(LIST_PROJECTION).sort({ workDate: -1, createdAt: -1 }).limit(200).lean();
  return docs.map((d) => {
    const mine = (d.members || []).find((m) => str(m.employee) === str(me));
    const active = activeStepOf(d) ?? (d.status === "members_ready" && str(d.leader) === str(me) ? 1 : null);
    return {
      _id: str(d._id),
      docNo: d.docNo || null,
      jobName: d.jobName,
      workDate: d.workDate,
      startTime: d.startTime,
      endTime: d.endTime,
      placeName: d.placeName,
      status: d.status,
      creatorNameTh: d.creatorNameTh,
      memberCount: (d.members || []).length,
      acceptedCount: (d.members || []).filter((m) => m.status === "accepted").length,
      myStatus: mine?.status || null,
      activeStep: active,
      activeStepStatus: active ? (d.approvals || []).find((a) => a.step === active)?.status : null,
      progress: progressOf(d),
      updatedAt: d.updatedAt,
    };
  });
}

/** Menu badge: { invites, approvals } waiting for the caller. Zeros for an unlinked account. */
export async function badgeCounts(session) {
  const emp = await getOwnEmployee(session, "_id");
  if (!emp) return { invites: 0, approvals: 0 };
  const [invites, approvals] = await Promise.all([
    OffsiteRequest.countDocuments(invitesMatch(emp._id)),
    OffsiteRequest.countDocuments(activeApprovalMatch(emp._id)),
  ]);
  return { invites, approvals };
}

/** Everyone who can be picked as a member: names, position, department. */
export function listPickableEmployees() {
  return Employee.find({})
    .select(`_id ${EMPLOYEE_NAME_FIELDS} empAutoId position department`)
    .sort({ firstNameTh: 1, firstName: 1 })
    .lean();
}

/* ── writes: creator & members ─────────────────────────────── */

export async function createRequest(session, input = {}) {
  const emp = await viewerEmployee(session);
  const fields = readInput(input, emp._id);
  const members = await buildMembers(input.members, emp);
  const doc = new OffsiteRequest({
    ...fields,
    ...(await creatorSnapshot(emp)),
    createdBy: emp._id,
    createdByUser: session.user.id,
    leader: input.leader,
    members,
    approvals: [
      { step: 1, role: "leader", status: "waiting" },
      { step: 2, role: "accounting_head", status: "waiting" },
      { step: 3, role: "hr_head", status: "waiting" },
    ],
    status: "draft",
    revision: 0,
  });
  pointStep1AtLeader(doc);
  addEvent(doc, session, "created", fields.jobName);
  await save(doc, session);
  return result(doc, emp, true, session.user);
}

export async function updateRequest(session, id, input = {}) {
  const { doc, emp, isCreator } = await loadOwn(session, id);
  requireCreator(isCreator);
  assertFrom(doc, "update");
  const fields = readInput(input, emp._id);
  doc.set(fields);
  doc.members = await buildMembers(input.members, emp, doc.members);
  doc.leader = input.leader;
  pointStep1AtLeader(doc); // a signed step 1 is settled on send
  addEvent(doc, session, "updated");
  await save(doc, session);
  return result(doc, emp, isCreator, session.user);
}

/**
 * Send (or resend) invitations. A creator who is the team leader is
 * auto-accepted with their saved signature; any other creator is invited
 * like a member. On a resend, members who already accepted stay accepted — unless
 * the job details (name, date, time, place, travel) changed since the last send,
 * in which case everyone is invited again. Declined members still listed and
 * members not yet sent an invitation are invited; pending ones stay pending.
 * After a return, the approval steps are reset (resetApprovals) and the
 * change summary recorded. The first send assigns the docNo.
 */
export async function sendInvitations(session, id, opts) {
  const deps = withDefaults(opts);
  const { doc, emp, isCreator } = await loadOwn(session, id);
  requireCreator(isCreator);
  assertFrom(doc, "send");

  const plain = doc.toObject();
  readInput(
    { ...plain, workDate: plain.workDate?.toISOString().slice(0, 10), members: plain.members.map((m) => ({ employee: str(m.employee), duty: m.duty })), leader: str(plain.leader) },
    emp._id
  );
  const creatorLeads = isLeader(doc, emp._id);
  const creatorPng = creatorLeads ? await requireSignature(emp._id) : null;

  const now = new Date();
  const revision = (doc.revision || 0) + 1;
  const key = detailsKey(doc);
  let detailsChanged = !!doc.sentDetailsKey && doc.sentDetailsKey !== key;
  let invited = 0;

  if (doc.status === "returned" && doc.returnSnapshot) {
    const changes = diffSnapshot(doc.returnSnapshot, doc);
    if (changes.fields.includes("travelMode")) detailsChanged = true; // outside detailsKey (see there)
    doc.changeSummary = { fromRevision: doc.returnSnapshot.revision, toRevision: revision, ...changes };
    resetApprovals(doc, changes.memberSetChanged, now);
    const newLeaderSigns = pointStep1AtLeader(doc, { resign: true });
    doc.returnSnapshot = null;
    addEvent(
      doc,
      session,
      "approvals_reset",
      changes.memberSetChanged
        ? "รายชื่อสมาชิกเปลี่ยน — ทุกขั้นต้องเซ็นใหม่"
        : `รายชื่อสมาชิกเหมือนเดิม — ขั้นที่อนุมัติแล้วยืนยันอีกครั้ง${
            newLeaderSigns
              ? " (หัวหน้าทีมเปลี่ยน — หัวหน้าทีมคนใหม่เซ็นขั้นที่ 1)"
              : stepOf(doc, 1).status === "needs_reconfirm"
                ? " (หัวหน้าทีมยืนยันขั้นที่ 1 อีกครั้ง)"
                : ""
          }`
    );
  } else {
    pointStep1AtLeader(doc, { resign: true });
  }

  for (const m of doc.members) {
    if (creatorLeads && str(m.employee) === str(emp._id)) {
      if (m.status !== "accepted" || detailsChanged || !m.signature) {
        m.set({ status: "accepted", signature: creatorPng, respondedAt: now, declineReason: "", invitedInRevision: revision });
      }
    } else if (detailsChanged || m.status === "declined" || m.invitedInRevision == null) {
      m.set({ status: "invited", signature: "", respondedAt: null, declineReason: "", invitedInRevision: revision });
      invited += 1;
    }
  }

  doc.set({ ...(await creatorSnapshot(emp)), revision, sentDetailsKey: key });
  addEvent(
    doc,
    session,
    "invitations_sent",
    `ครั้งที่ ${revision}: เชิญ ${invited} คน${detailsChanged ? " (รายละเอียดงานเปลี่ยน — เชิญสมาชิกทุกคนใหม่)" : ""}`
  );
  if (allAccepted(doc)) await afterMembersAccepted(doc, session, deps);
  else doc.status = "inviting";

  // Last, so a refused send (409 above) consumes no number.
  if (!doc.docNo) doc.docNo = await nextDocNo();
  await save(doc, session);
  return result(doc, emp, isCreator, session.user);
}

/** A member answers their invitation: { action: "accept" | "decline", reason }. */
export async function respondToInvitation(session, id, { action, reason, revision } = {}, opts) {
  const deps = withDefaults(opts);
  const { doc, emp, isCreator } = await loadOwn(session, id);
  const member = doc.members.find((m) => str(m.employee) === str(emp._id));
  if (!member) throw new OffsiteError("คุณไม่ได้อยู่ในรายชื่อสมาชิกของคำขอนี้", 403);
  if (isCreator && isLeader(doc, emp._id)) throw new OffsiteError("ผู้สร้างคำขอที่เป็นหัวหน้าทีมตอบรับโดยอัตโนมัติเมื่อส่งคำเชิญ", 409);
  assertFrom(doc, "respond");
  assertRevision(doc, revision);
  if (member.status !== "invited") {
    throw stale(`คุณตอบคำเชิญนี้แล้ว (${MEMBER_STATUS_LABELS[member.status] || member.status})`);
  }

  const now = new Date();
  if (action === "accept") {
    const png = await requireSignature(emp._id);
    member.set({ status: "accepted", signature: png, respondedAt: now, declineReason: "" });
    addEvent(doc, session, "member_accepted", member.nameSnapshot);
    if (allAccepted(doc)) await afterMembersAccepted(doc, session, deps);
  } else if (action === "decline") {
    if (isCreator) {
      throw new OffsiteError("ผู้สร้างคำขอปฏิเสธคำเชิญของตัวเองไม่ได้ — หากต้องการเปลี่ยนแปลง ให้ “ยกเลิกคำขอ” หรือ “แก้ไข” เมื่อคำขอถูกส่งกลับ", 409);
    }
    const why = requireReason(reason, "ปฏิเสธ");
    member.set({ status: "declined", signature: "", respondedAt: now, declineReason: why });
    addEvent(doc, session, "member_declined", `${member.nameSnapshot}: ${why}`);
    markReturned(doc, session, { step: 0, byName: member.nameSnapshot, reason: why });
  } else {
    throw new OffsiteError("action ต้องเป็น accept หรือ decline", 400);
  }
  await save(doc, session);
  return result(doc, emp, isCreator, session.user);
}

/** Step 1: the team leader signs (or re-signs); step 2 becomes active. */
export async function submitStep1(session, id, opts) {
  const deps = withDefaults(opts);
  const { doc, emp, isCreator } = await loadOwn(session, id);
  if (!isLeader(doc, emp._id)) throw new OffsiteError("เฉพาะหัวหน้าทีมเท่านั้นที่ลงนามขั้นที่ 1 ได้", 403);
  assertFrom(doc, "submit");
  assertRevision(doc, opts?.revision);
  if (!allAccepted(doc)) throw stale("สมาชิกยังตอบรับไม่ครบทุกคน");
  if (stepOf(doc, 1).status === "needs_reconfirm") throw stale("ขั้นที่ 1 ต้อง “ยืนยันอีกครั้ง” ไม่ต้องเซ็นใหม่");
  const png = await requireSignature(emp._id);

  const now = new Date();
  // The leader is always a member, so step 1 is never a tagged self-approval.
  stepOf(doc, 1).set({ role: "leader", approver: emp._id, approverName: nameOf(emp), status: "approved", signature: png, signedAt: now, confirmedAt: now, reason: "", selfApproval: false });
  const creator = isCreator ? emp : await Employee.findById(doc.createdBy).select(VIEWER_FIELDS).lean();
  if (creator) doc.set(await creatorSnapshot(creator));
  addEvent(doc, session, "step1_signed", nameOf(emp));
  await activateNext(doc, session, deps);
  await save(doc, session);
  return result(doc, emp, isCreator, session.user);
}

/**
 * ยืนยันอีกครั้ง (step 1): after a content-only resend, a leader who is not
 * the creator confirms the step they signed before (signature kept); then
 * step 2 activates (needs_reconfirm or fresh, as activateNext decides).
 */
export async function reconfirmStep1(session, id, opts) {
  const deps = withDefaults(opts);
  const { doc, emp, isCreator } = await loadOwn(session, id);
  if (!isLeader(doc, emp._id)) throw new OffsiteError("เฉพาะหัวหน้าทีมเท่านั้นที่ยืนยันขั้นที่ 1 ได้", 403);
  assertFrom(doc, "submit");
  assertRevision(doc, opts?.revision);
  if (!allAccepted(doc)) throw stale("สมาชิกยังตอบรับไม่ครบทุกคน");
  const a = stepOf(doc, 1);
  if (a.status !== "needs_reconfirm") throw stale("ขั้นที่ 1 ไม่ได้รอการยืนยันอีกครั้ง");
  a.set({ status: "approved", confirmedAt: new Date() });
  addEvent(doc, session, "step1_reconfirmed", a.approverName);
  await activateNext(doc, session, deps);
  await save(doc, session);
  return result(doc, emp, isCreator, session.user);
}

export async function cancelRequest(session, id, { reason } = {}) {
  const { doc, emp, isCreator } = await loadOwn(session, id);
  requireCreator(isCreator);
  assertFrom(doc, "cancel"); // the creator's own request: no revision check (cancelling is always about this request)
  const why = requireReason(reason, "ยกเลิก");
  doc.status = "cancelled";
  doc.resign = null;
  addEvent(doc, session, "cancelled", why);
  await save(doc, session);
  return result(doc, emp, isCreator, session.user);
}

/* ── amend a sent request (round 46) ───────────────────────── */

/** The request in diffAmend's shape (offsiteRules). */
function amendShape(r) {
  return {
    jobName: r.jobName,
    workDate: workDateInput(r.workDate),
    startTime: r.startTime,
    endTime: r.endTime,
    placeName: r.placeName,
    address: r.address,
    travelMode: normalizeTravelModes(r.travelMode),
    description: r.description,
    note: r.note,
    leader: str(r.leader),
    members: (r.members || []).map((m) => ({ employee: str(m.employee), duty: m.duty, name: m.nameSnapshot })),
  };
}

/**
 * แก้ไข a sent request (round 46): the creator, HR (offsite_hr) or
 * superadmin, in AMEND_STATUSES (C0: draft / returned keep updateRequest +
 * sendInvitations). `input`: the form fields, members, leader, plus
 * `reason`, `revision` and `version` (offsiteVersion) of the page — a stale
 * page is 409 AMEND_STALE_MESSAGE.
 *
 *   details only (C1, a duty alone: C5) → fields applied; members,
 *     approvals, signatures, status and revision untouched; sentDetailsKey
 *     follows; event amended_details; FYI to members + approvers who signed.
 *   members added / removed or leader changed → revision + 1; new members
 *     invited (kept members keep their answer and signature); every approval
 *     step that had moved → needs_resign (signatures cleared, self-approval
 *     re-tagged when signed again); step 1 → the (new) leader; event
 *     amended_members; status inviting while anyone is invited, else
 *     members_ready (step 1 pending — the leader is emailed). The usual flow
 *     then runs to approved; `resign` makes its "your turn" emails the
 *     re-sign variant. Removed members get an FYI.
 * Never touched: docNo, pastApprovers, hrSummary (C1: a travel change on a
 * request whose allowance HR already chose sets travelReviewAt instead).
 */
export async function amendRequest(session, id, input = {}, opts) {
  const deps = withDefaults(opts);
  const { doc, emp, isCreator } = await loadOwn(session, id, { readOnly: true });
  const user = session.user;
  if (!(isCreator || canAccess(user, "offsite_hr") || user?.isSuperadmin === true)) {
    throw new OffsiteError("เฉพาะผู้สร้างคำขอ ฝ่ายบุคคล หรือผู้ดูแลระบบเท่านั้นที่แก้ไขคำขอนี้ได้", 403);
  }
  if (!AMEND_STATUSES.includes(doc.status)) {
    throw stale(
      doc.status === "cancelled"
        ? "คำขอนี้ถูกยกเลิกแล้ว แก้ไขไม่ได้"
        : `คำขอสถานะ “${STATUS_LABELS[doc.status] || doc.status}” ใช้การแก้ไขแบบเดิม (แก้ไขแล้วส่งคำเชิญ)`
    );
  }
  if (input.revision == null || input.revision === "" || Number(input.revision) !== Number(doc.revision || 0)) throw stale(AMEND_STALE_MESSAGE);
  if (input.version && input.version !== offsiteVersion(doc)) throw stale(AMEND_STALE_MESSAGE);

  const fields = readInput(input, doc.createdBy);
  const wanted = (input.members || []).map((m) => ({ employee: str(m?.employee), duty: clean(m?.duty) }));
  if (wanted.some((m) => !mongoose.isValidObjectId(m.employee))) throw new OffsiteError("รหัสพนักงานไม่ถูกต้อง", 400);
  const old = new Map(doc.members.map((m) => [str(m.employee), m.toObject()]));
  const newIds = wanted.map((m) => m.employee).filter((x) => !old.has(x));
  const newEmps = newIds.length ? await Employee.find({ _id: { $in: newIds } }).select(`_id ${EMPLOYEE_NAME_FIELDS}`).lean() : [];
  if (newEmps.length !== newIds.length) throw new OffsiteError("ไม่พบพนักงานบางคนที่เลือก", 400, { errors: { members: "ไม่พบพนักงานบางคนที่เลือก" } });
  const newName = new Map(newEmps.map((e) => [str(e._id), nameOf(e)]));
  const nameFor = (x) => old.get(x)?.nameSnapshot || newName.get(x) || "";

  const leader = str(input.leader);
  const diff = diffAmend(amendShape(doc), { ...fields, leader, members: wanted.map((m) => ({ ...m, name: nameFor(m.employee) })) });
  if (!diff.changed) throw new OffsiteError("ไม่มีการเปลี่ยนแปลงข้อมูล", 400);
  const reason = clean(input.reason);
  if (amendReasonRequired(diff) && !reason) {
    throw new OffsiteError("กรุณาระบุเหตุผลการแก้ไข (จำเป็นเมื่อเปลี่ยนสมาชิก)", 400, { errors: { reason: "กรุณาระบุเหตุผลการแก้ไข" } });
  }
  if (reason.length > AMEND_REASON_MAX) throw new OffsiteError(`เหตุผลยาวเกิน ${AMEND_REASON_MAX} ตัวอักษร`, 400, { errors: { reason: `เหตุผลยาวเกิน ${AMEND_REASON_MAX} ตัวอักษร` } });

  const now = new Date();
  const lines = changeSummaryLines(diff);
  const byName = emp ? nameOf(emp) : clean(user?.name) || "ผู้ดูแลระบบ";
  const extra = { byName, lines, reason };
  if (diff.fields.includes("travelMode") && doc.hrSummary?.allowanceOption) doc.travelReviewAt = now; // C1
  doc.set(fields);

  if (!amendNeedsResign(diff)) {
    // Details only: duties (C5) in place; answers, signatures, approvals, status and revision stay.
    for (const m of doc.members) {
      const w = wanted.find((x) => x.employee === str(m.employee));
      if (w && w.duty !== m.duty) m.duty = w.duty;
    }
    if (doc.sentDetailsKey) doc.sentDetailsKey = detailsKey(doc); // a later resend must not see a pending change
    addEvent(doc, session, "amended_details", lines.join(" · "), extra);
  } else {
    const revision = (doc.revision || 0) + 1;
    doc.members = wanted.map((w) => {
      const prev = old.get(w.employee);
      if (prev) return { ...prev, duty: w.duty };
      return { employee: w.employee, nameSnapshot: nameFor(w.employee), duty: w.duty, status: "invited", signature: "", respondedAt: null, declineReason: "", invitedInRevision: revision };
    });
    doc.leader = leader;
    for (const a of doc.approvals) if (a.status !== "waiting") a.set({ status: "needs_resign", ...clearSign });
    pointStep1AtLeader(doc);
    doc.set({
      revision,
      sentDetailsKey: detailsKey(doc),
      changeSummary: {
        fromRevision: revision - 1,
        toRevision: revision,
        fields: diff.fields,
        membersAdded: diff.membersAdded,
        membersRemoved: diff.membersRemoved,
        memberSetChanged: diff.memberSetChanged,
        leaderChange: diff.leaderChange,
      },
      resign: { at: now, byName, lines, reason, revision },
    });
    addEvent(doc, session, "amended_members", lines.join(" · "), extra);
    if (diff.addedIds.length) addEvent(doc, session, "invitations_sent", `ครั้งที่ ${revision}: เชิญสมาชิกใหม่ ${diff.addedIds.length} คน`);
    if (allAccepted(doc)) await afterMembersAccepted(doc, session, deps); // → members_ready (step 1 re-signs)
    else doc.status = "inviting";
    doc.$locals.notifyExtra = { removed: diff.removedIds }; // C3: removal FYI (they are no longer on the request)
  }
  await save(doc, session);
  return result(doc, emp, isCreator, user);
}

/* ── writes: approvers (steps 2–3) ─────────────────────────── */

/**
 * Load for an approver action on `step` (default: the active step). 409 when
 * the request is not in approval or `step` is not the active one; 403 when
 * the caller is not that step's approver.
 */
async function loadForDecision(session, id, step, revision) {
  const loaded = await loadOwn(session, id);
  const { doc, emp } = loaded;
  if (doc.status === "approved") throw stale("คำขอนี้อนุมัติครบแล้ว แก้ไขหรือลงนามเพิ่มไม่ได้");
  assertFrom(doc, "decide");
  assertRevision(doc, revision);
  const active = activeStepOf(doc);
  const n = step == null || step === "" ? active : Number(step);
  if (!active || n !== active) throw stale(`ขั้นที่ ${n} ไม่ใช่ขั้นที่รอดำเนินการอยู่ตอนนี้`);
  const a = stepOf(doc, n);
  if (str(a.approver) !== str(emp._id)) throw new OffsiteError("คุณไม่ใช่ผู้อนุมัติของขั้นนี้", 403);
  return { ...loaded, n, a };
}

/** Validate and store the HR section (400 with field errors). */
function applyHrSummary(doc, input = {}) {
  const errors = validateHrSummary(input);
  if (Object.keys(errors).length) throw new OffsiteError("กรุณากรอกส่วนสำหรับฝ่ายบุคคลให้ครบถ้วน", 400, { errors });
  doc.hrSummary = {
    allowanceOption: input.allowanceOption,
    amountPerPerson: allowanceNeedsAmount(input.allowanceOption) ? Number(input.amountPerPerson) : null,
    note: clean(input.note),
  };
  doc.travelReviewAt = null; // C1: HR has looked at the allowance again
}

/** Step 3 approver saves the HR section without approving. */
export async function saveHrSummary(session, id, hrSummary, { revision } = {}) {
  const { doc, emp, isCreator, n, a } = await loadForDecision(session, id, 3, revision);
  if (n !== 3 || a.status !== "pending") throw stale("แก้ไขส่วนสำหรับฝ่ายบุคคลไม่ได้ในขั้นนี้");
  applyHrSummary(doc, hrSummary);
  addEvent(doc, session, "hr_summary_saved", a.approverName);
  await save(doc, session);
  return result(doc, emp, isCreator, session.user);
}

/**
 * อนุมัติ: the active step's approver signs with their saved signature. Step 3
 * requires the HR section (sent as `hrSummary`, or saved before). The next
 * step activates; after step 3 the request is approved.
 */
export async function approveStep(session, id, { step, hrSummary, revision } = {}, opts) {
  const deps = withDefaults(opts);
  const { doc, emp, isCreator, n, a } = await loadForDecision(session, id, step, revision);
  if (a.status === "needs_reconfirm") throw stale("ขั้นนี้ต้อง “ยืนยันอีกครั้ง” ไม่ต้องเซ็นใหม่");
  if (n === 3) {
    if (hrSummary) applyHrSummary(doc, hrSummary);
    const errors = validateHrSummary(doc.toObject().hrSummary || {});
    if (Object.keys(errors).length) throw new OffsiteError("กรุณากรอกส่วนสำหรับฝ่ายบุคคลก่อนอนุมัติ", 400, { errors });
  }
  const png = await requireSignature(emp._id);
  const now = new Date();
  const self = inRequest(doc, emp._id);
  a.set({ status: "approved", signature: png, signedAt: now, confirmedAt: now, reason: "", selfApproval: self });
  addPastApprover(doc, emp._id);
  addEvent(doc, session, `step${n}_approved`, `${a.approverName}${self ? ` (${SELF_APPROVAL_LABEL})` : ""}`);
  await activateNext(doc, session, deps); // 409 here → nothing saved
  await save(doc, session);
  return result(doc, emp, isCreator, session.user);
}

/** ยืนยันอีกครั้ง: a needs_reconfirm step's approver confirms; the earlier signature is kept. */
export async function reconfirmStep(session, id, { step, revision } = {}, opts) {
  const deps = withDefaults(opts);
  const { doc, emp, isCreator, n, a } = await loadForDecision(session, id, step, revision);
  if (a.status !== "needs_reconfirm") throw stale("ขั้นนี้ต้องลงนามใหม่ ไม่ใช่ยืนยันอีกครั้ง");
  a.set({ status: "approved", confirmedAt: new Date() });
  addPastApprover(doc, emp._id);
  addEvent(doc, session, `step${n}_reconfirmed`, a.approverName);
  await activateNext(doc, session, deps);
  await save(doc, session);
  return result(doc, emp, isCreator, session.user);
}

/** ไม่อนุมัติ: required reason; the request goes back to the creator. */
export async function rejectStep(session, id, { step, reason, revision } = {}) {
  const { doc, emp, isCreator, n, a } = await loadForDecision(session, id, step, revision);
  const why = requireReason(reason, "ไม่อนุมัติ");
  a.set({ status: "rejected", signature: "", signedAt: null, confirmedAt: null, reason: why });
  addPastApprover(doc, emp._id);
  addEvent(doc, session, `step${n}_rejected`, `${a.approverName}: ${why}`);
  markReturned(doc, session, { step: n, byName: a.approverName, reason: why });
  await save(doc, session);
  return result(doc, emp, isCreator, session.user);
}

/** OffsiteError → JSON response body + status; anything else is a 500. */
export function offsiteErrorResponse(e, tag) {
  if (e instanceof OffsiteError) {
    return { body: { error: e.message, ...e.extra }, status: e.status };
  }
  console.error(`[offsite]${tag ? `[${tag}]` : ""}`, e);
  return { body: { error: "เกิดข้อผิดพลาดในระบบ" }, status: 500 };
}
