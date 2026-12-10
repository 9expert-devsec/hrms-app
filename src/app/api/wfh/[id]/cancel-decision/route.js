// POST /api/wfh/[id]/cancel-decision { decision: approved|rejected, note, revision? }
// HR signers only; approved → cancelled, rejected → approved (lib/approvalFlow/cancel.js).
import { wfhDecideCancel } from "@/lib/wfh/approval";
import { APPROVER_PAGES, brief, runWfh } from "@/lib/wfh/http";

export async function POST(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  return runWfh(APPROVER_PAGES, "POST /api/wfh/[id]/cancel-decision", async (session) => brief(await wfhDecideCancel(session, id, body)));
}
