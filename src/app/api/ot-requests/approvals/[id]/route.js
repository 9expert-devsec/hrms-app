// GET /api/ot-requests/approvals/[id] — one OT request for the อนุมัติคำขอ detail panel (404 for anyone it does not name).
import { otApprovalDetail } from "@/lib/ot/approval";
import { APPROVER_PAGES, runWfh } from "@/lib/wfh/http";

export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const { id } = await params;
  return runWfh(APPROVER_PAGES, "GET /api/ot-requests/approvals/[id]", (session) => otApprovalDetail(session, id));
}
