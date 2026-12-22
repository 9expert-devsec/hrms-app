// POST /api/ot-requests/[id]/cancel — the owner cancels (pending, returned, or approved: no approval needed;
// the approver who approved gets an email). Refused while an OT record exists on that day.
import { cancelOtRequest } from "@/lib/ot/requests";
import { brief, runWfh } from "@/lib/wfh/http";

export async function POST(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  return runWfh(["self_ot_request"], "POST /api/ot-requests/[id]/cancel", async (session) => brief(await cancelOtRequest(session, id, body)));
}
