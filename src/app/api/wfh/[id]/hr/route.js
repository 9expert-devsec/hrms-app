// POST /api/wfh/[id]/hr { decision: approved|returned, note, revision?, signature? } — an HR signer.
import { wfhHr } from "@/lib/wfh/approval";
import { APPROVER_PAGES, brief, runWfh } from "@/lib/wfh/http";

export async function POST(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  return runWfh(APPROVER_PAGES, "POST /api/wfh/[id]/hr", async (session) => brief(await wfhHr(session, id, body)));
}
