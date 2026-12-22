// POST /api/ot-requests/[id]/change { date, startTime, endTime, hours, reason, revision } — เปลี่ยนวัน: one
// transaction creates the new pending request and cancels this one (lib/ot/requests.js changeOtRequestDay).
import { changeOtRequestDay } from "@/lib/ot/requests";
import { brief, runWfh } from "@/lib/wfh/http";

export async function POST(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  return runWfh(["self_ot_request"], "POST /api/ot-requests/[id]/change", async (session) => {
    const { request, replaced } = await changeOtRequestDay(session, id, body);
    return { ...brief(request), replaced };
  }, { status: 201 });
}
