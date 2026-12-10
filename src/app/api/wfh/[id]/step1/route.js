// POST /api/wfh/[id]/step1 { decision: approved|returned, note, revision?, signature? } — approver (1) or (2).
import { wfhStep1 } from "@/lib/wfh/approval";
import { APPROVER_PAGES, brief, runWfh } from "@/lib/wfh/http";

export async function POST(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  return runWfh(APPROVER_PAGES, "POST /api/wfh/[id]/step1", async (session) => brief(await wfhStep1(session, id, body)));
}
