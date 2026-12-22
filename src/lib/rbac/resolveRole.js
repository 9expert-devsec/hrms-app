import "server-only";
import Role from "@/models/Role";
import Department from "@/models/Department";
import Employee from "@/models/Employee";
import LeaveSettings from "@/models/LeaveSettings";
import { SEED_ROLES, FALLBACK_ROLE_KEY } from "@/lib/rbac/seedRoles";
import { approvedByFilter } from "@/lib/ot/approvers";

/**
 * Server-only role lookups. Callers must have called dbConnect() first.
 */

function toRole(doc) {
  return {
    key: doc.key,
    name: doc.name,
    color: doc.color ?? null,
    pages: Array.isArray(doc.pages) ? doc.pages : [],
    isSystem: !!doc.isSystem,
    // Only the superadmin key may bypass checks, whatever a document says.
    isSuperadmin: !!doc.isSuperadmin && doc.key === "superadmin",
  };
}

/**
 * Role by key, or null when the key is unknown: the `roles` collection
 * first, then SEED_ROLES. Use this to VALIDATE a key someone submitted.
 */
export async function findRole(key) {
  const k = typeof key === "string" ? key.trim().toLowerCase() : "";
  if (!k) return null;
  const doc = await Role.findOne({ key: k }).lean();
  if (doc) return toRole(doc);
  const seed = SEED_ROLES.find((r) => r.key === k);
  return seed ? toRole(seed) : null;
}

/**
 * Role by key for a SIGNED-IN user: like findRole, but an unknown key
 * resolves to the employee role (least privilege) with a warning.
 */
export async function getRoleByKey(key) {
  const known = await findRole(key);
  if (known) return known;

  console.warn(`[rbac] unknown role key "${key}" — using "${FALLBACK_ROLE_KEY}"`);
  const fallback = await Role.findOne({ key: FALLBACK_ROLE_KEY }).lean();
  return toRole(fallback ?? SEED_ROLES.find((r) => r.key === FALLBACK_ROLE_KEY));
}

/**
 * _ids (as strings) of the departments this person heads. Single store:
 * User → Employee (as resolved in authorize) → Department.headOfDepartment.
 */
export async function getHeadOfDepartmentIds(employeeId) {
  if (!employeeId) return [];
  const depts = await Department.find({ headOfDepartment: employeeId }).select("_id").lean();
  return depts.map((d) => String(d._id));
}

/**
 * Does the leave flow name this person — approver (1)/(2) of an employee
 * (round 39 mapping) or an HR signer (ตั้งค่าการลา)? Opens อนุมัติการลา
 * (access.js canOpenLeaveApproval); a relationship, not a role.
 */
export async function isLeaveApproverEmployee(employeeId) {
  if (!employeeId) return false;
  const [mapped, signer] = await Promise.all([
    // Round 53: an OT-only approver (custom OT pair) reaches อนุมัติคำขอ too.
    Employee.exists(approvedByFilter(employeeId)),
    isLeaveHrSignerEmployee(employeeId),
  ]);
  return !!(mapped || signer);
}

/** Is this person an HR signer (ตั้งค่าการลา)? Opens the email log's leave rows (round 42). */
export async function isLeaveHrSignerEmployee(employeeId) {
  if (!employeeId) return false;
  return !!(await LeaveSettings.exists({ key: "default", hrSigners: employeeId }));
}
