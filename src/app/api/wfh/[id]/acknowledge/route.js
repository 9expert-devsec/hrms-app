// POST /api/wfh/[id]/acknowledge { revision?, signature? } — the other approver's รับทราบ.
import { wfhAcknowledge } from "@/lib/wfh/approval";
import { APPROVER_PAGES, brief, runWfh } from "@/lib/wfh/http";

export async function POST(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  return runWfh(APPROVER_PAGES, "POST /api/wfh/[id]/acknowledge", async (session) => brief(await wfhAcknowledge(session, id, body)));
}
