// GET /api/wfh/all?q=&dept=&from=&to=&status=&page= — Work from home ทั้งหมด (wfh_all: HR, superadmin).
import { allWfh } from "@/lib/wfh/all";
import { runWfh } from "@/lib/wfh/http";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const params = new URL(req.url).searchParams;
  return runWfh(["wfh_all"], "GET /api/wfh/all", () => allWfh(params));
}
