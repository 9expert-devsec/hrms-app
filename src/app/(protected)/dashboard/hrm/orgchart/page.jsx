// src/app/(protected)/dashboard/hrm/orgchart/page.jsx
export const dynamic = "force-dynamic";

import dbConnect from "@/lib/mongoose";
import Employee from "@/models/Employee";
import Department from "@/models/Department";
import { requirePage } from "@/lib/rbac/guard";
import { canAccess } from "@/lib/rbac/access";
import { sortDepartments } from "@/lib/departmentOrder";
import { buildOrgChart } from "./orgData";
import OrgFlowClient from "./OrgFlowClient";

export default async function OrgChartPage() {
  const session = await requirePage("orgchart");
  await dbConnect();

  // HR's display order (lib/departmentOrder.js) for the department cards. The
  // head is the one assigned on the กำหนดหัวหน้าแผนก page (lib/hod.js).
  const deps = sortDepartments(
    await Department.find({}).select("_id code name color sortOrder headOfDepartment").lean()
  );

  const emps = await Employee.find({})
    .select("_id firstName lastName firstNameTh lastNameTh nickName position level department departmentId photoUrl photoCrop")
    .lean();

  return (
    <OrgFlowClient
      chart={JSON.parse(JSON.stringify(buildOrgChart(deps, emps)))}
      canAssignHeads={canAccess(session.user, "hod_settings")}
    />
  );
}
