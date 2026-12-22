// GET  /api/ot-requests — everything the ขอทำ OT page needs (the caller's own requests, stats, calendar, approvers).
// POST /api/ot-requests { date, startTime, endTime, hours, work } — submit an OT request (lib/ot/requests.js).
import { buildOtRequestContext, submitOtRequest } from "@/lib/ot/requests";
import { brief, runWfh } from "@/lib/wfh/http";

export const dynamic = "force-dynamic";
const SELF = ["self_ot_request"];

export async function GET() {
  return runWfh(SELF, "GET /api/ot-requests", (session) => buildOtRequestContext(session));
}

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  return runWfh(SELF, "POST /api/ot-requests", async (session) => brief(await submitOtRequest(session, body)), { status: 201 });
}
