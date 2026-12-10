// GET /api/wfh/approvals/[id] — one WFH request for the อนุมัติคำขอ detail panel (404 for anyone it does not name).
import { wfhApprovalDetail } from "@/lib/wfh/approval";
import { APPROVER_PAGES, runWfh } from "@/lib/wfh/http";

export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const { id } = await params;
  return runWfh(APPROVER_PAGES, "GET /api/wfh/approvals/[id]", (session) => wfhApprovalDetail(session, id));
}
