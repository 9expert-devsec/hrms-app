// PATCH /api/ot-requests/[id] { date, startTime, endTime, hours, work, revision } — the owner edits a pending or
// "ไม่อนุมัติ" (returned) request: revision + 1, back to pending. Someone else's id → 404.
import { editOtRequest } from "@/lib/ot/requests";
import { brief, runWfh } from "@/lib/wfh/http";

export async function PATCH(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  return runWfh(["self_ot_request"], "PATCH /api/ot-requests/[id]", async (session) => brief(await editOtRequest(session, id, body)));
}
