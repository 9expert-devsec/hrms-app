// GET /api/leave/all?period=&date=&month=&year=&from=&to=&q=&dept=&type=&status=&page= — การลาทั้งหมด
// (round 55, leave_all: HR, superadmin). Same filter function as the export (lib/leave/all.js).
import { allLeaves } from "@/lib/leave/all";
import { runWfh } from "@/lib/wfh/http";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const params = new URL(req.url).searchParams;
  return runWfh(["leave_all"], "GET /api/leave/all", () => allLeaves(params));
}
