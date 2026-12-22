// POST /api/ot-requests/[id]/decide { decision: approved|returned, note, revision } — approver (1) or (2);
// the first to act decides and approval is final. The loser of a race gets 409.
import { otDecide } from "@/lib/ot/approval";
import { APPROVER_PAGES, brief, runWfh } from "@/lib/wfh/http";

export async function POST(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  return runWfh(APPROVER_PAGES, "POST /api/ot-requests/[id]/decide", async (session) => brief(await otDecide(session, id, body)));
}
