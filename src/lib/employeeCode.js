import "server-only";
import Employee from "@/models/Employee";

/**
 * รหัสพนักงาน (Employee.empId, round 51) — the server side: the suggested
 * next code, the uniqueness check and the code to display. The format rule
 * lives with the other form rules (lib/employeeFormRules.js).
 *
 * Codes are unique case-insensitively ("it-0007" clashes with "IT-0007") and
 * stored exactly as typed. There is NO unique index yet: employees without a
 * code were found in round 51, and the index waits until HR has filled them
 * in. Until then two saves at the very same moment could both pass the check;
 * isDuplicateCodeError already handles the index's error for when it exists.
 */
export const CODE_TAKEN = "รหัสพนักงานนี้ถูกใช้แล้ว";

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The next code for a department: its prefix (empIdPrefix, else code, else
 * "EMP") + the highest run number among ITS employees' codes of the exact
 * form "<prefix>-<digits>", plus one, 4 digits. Hand-typed codes of any other
 * form are ignored; a number already used anywhere is skipped. Only a hint —
 * nothing is reserved.
 */
export async function suggestEmployeeCode(dep) {
  const prefix = dep?.empIdPrefix || dep?.code || "EMP";
  const employees = await Employee.find({ empId: { $type: "string" } }).select("empId departmentId").lean();
  const pattern = new RegExp(`^${escapeRe(prefix)}-(\\d+)$`);
  // BigInt: a hand-typed run number may be longer than a safe integer.
  let run = 0n;
  for (const e of employees) {
    if (String(e.departmentId) !== String(dep?._id)) continue;
    const m = pattern.exec(e.empId);
    if (m && BigInt(m[1]) > run) run = BigInt(m[1]);
  }
  const taken = new Set(employees.map((e) => e.empId.toLowerCase()));
  let code;
  do {
    run += 1n;
    code = `${prefix}-${String(run).padStart(4, "0")}`;
  } while (taken.has(code.toLowerCase()));
  return code;
}

/** Is the code used by another employee (case-insensitive)? `exceptId` = the one being edited. */
export async function isCodeTaken(code, exceptId = null) {
  const other = await Employee.findOne({ empId: code, ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
    .collation({ locale: "en", strength: 2 })
    .select("_id")
    .lean();
  return !!other;
}

/** A duplicate-key error from a unique index on empId (two saves at once). */
export const isDuplicateCodeError = (e) => e?.code === 11000 && !!e?.keyPattern?.empId;

/** The code to show for an employee: empId, or the running number while HR has not set one. */
export const employeeCodeOf = (e) => e?.empId || (e?.empAutoId != null ? String(e.empAutoId) : "");
