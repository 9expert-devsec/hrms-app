import mongoose from "mongoose";
import dbConnect from "@/lib/mongoose";
import Department from "@/models/Department";
import { requirePageApi } from "@/lib/rbac/guard";
import { suggestEmployeeCode } from "@/lib/employeeCode";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };

/** GET ?departmentId= → { ok, code }: the suggested next รหัสพนักงาน. Nothing is reserved. */
export async function GET(req) {
  const gate = await requirePageApi("employees");
  if (gate.res) return gate.res;

  const departmentId = new URL(req.url).searchParams.get("departmentId");
  if (!mongoose.isValidObjectId(departmentId)) {
    return Response.json({ ok: false, message: "departmentId invalid" }, { status: 400, headers: NO_STORE });
  }
  await dbConnect();
  const dep = await Department.findById(departmentId).select("code empIdPrefix").lean();
  if (!dep) return Response.json({ ok: false, message: "department not found" }, { status: 404, headers: NO_STORE });
  return Response.json({ ok: true, code: await suggestEmployeeCode(dep) }, { headers: NO_STORE });
}
