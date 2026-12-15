import { employeeDisplayName, employeeNameSearchText } from "@/lib/employeeName";

/**
 * Turns departments + employees into what the org chart draws. Pure.
 *
 * { executives: [{ role: "CEO" | "COO", person }],
 *   departments: [{ id, name, color, head: person | null, members: [person] }] }
 */

/** Holds only the executives, who have their own cards. */
const HIDDEN_DEPARTMENT = "MD";
const FALLBACK_COLOR = "#2486FF";

/** "#rrggbb" for any valid short or long hex, else the fallback blue. */
function hexColor(value) {
  const hex = String(value || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  if (/^#[0-9a-f]{3}$/i.test(hex)) return `#${[...hex.slice(1)].map((c) => c + c).join("")}`;
  return FALLBACK_COLOR;
}

const idOf = (value) => (value ? String(value) : "");
const isCode = (a, b) => String(a || "").trim().toUpperCase() === String(b || "").trim().toUpperCase();

const byLevelThenName = (a, b) =>
  (b.level || 0) - (a.level || 0) || employeeDisplayName(a).localeCompare(employeeDisplayName(b), "th");

function pickExecutives(employees) {
  const withTitle = (title) => employees.find((e) => new RegExp(`(^|\\W)${title}(\\W|$)`, "i").test(e.position || ""));
  const ceo = withTitle("CEO") || [...employees].sort((a, b) => (b.level || 0) - (a.level || 0))[0];
  const coo = withTitle("COO");
  return [
    ceo && { role: "CEO", employee: ceo },
    coo && coo !== ceo && { role: "COO", employee: coo },
  ].filter(Boolean);
}

function toPerson(e) {
  const position = (e.position || "").trim();
  return {
    id: idOf(e._id),
    name: employeeDisplayName(e) || e.nickName || "-",
    position: position || "-",
    photoUrl: e.photoUrl || "",
    photoCrop: e.photoCrop || null,
    search: `${employeeNameSearchText(e)} ${position.toLowerCase()}`,
  };
}

/** `departments` must already be in HR's display order. */
export function buildOrgChart(departments, employees) {
  const executives = pickExecutives(employees);
  const executiveIds = new Set(executives.map((x) => idOf(x.employee._id)));
  const byId = new Map(employees.map((e) => [idOf(e._id), e]));
  const departmentIdOf = (e) =>
    idOf(e.departmentId) || idOf(departments.find((d) => e.department && isCode(d.code, e.department))?._id);

  return {
    executives: executives.map(({ role, employee }) => ({ role, person: toPerson(employee) })),
    departments: departments
      .filter((d) => !isCode(d.code, HIDDEN_DEPARTMENT))
      .map((d) => {
        const id = idOf(d._id);
        // The assigned head only, whichever department they belong to — never a guess.
        const head = byId.get(idOf(d.headOfDepartment)) || null;
        const members = employees
          .filter((e) => e !== head && !executiveIds.has(idOf(e._id)) && departmentIdOf(e) === id)
          .sort(byLevelThenName);
        return {
          id,
          name: d.name || d.code || "-",
          color: hexColor(d.color),
          head: head && toPerson(head),
          members: members.map(toPerson),
        };
      }),
  };
}
