// POST /api/wfh/[id]/cancel-request { reason } — the requester or approver (1)/(2)
// asks to cancel an approved WFH; an HR signer decides (lib/approvalFlow/cancel.js).
import { wfhRequestCancel } from "@/lib/wfh/approval";
import { brief, runWfh } from "@/lib/wfh/http";

export async function POST(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  // Any signed-in user; the request decides who may ask (anyone else → 404).
  return runWfh(["dashboard", "self_wfh"], "POST /api/wfh/[id]/cancel-request", async (session) => brief(await wfhRequestCancel(session, id, body)));
}
