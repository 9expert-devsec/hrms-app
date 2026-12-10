// POST /api/wfh/[id]/resubmit — the owner sends a returned request again (revision + 1, back to step 1).
import { resubmitWfh } from "@/lib/wfh/requests";
import { SELF_PAGES, brief, runWfh } from "@/lib/wfh/http";

export async function POST(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  return runWfh(SELF_PAGES, "POST /api/wfh/[id]/resubmit", async (session) => brief(await resubmitWfh(session, id, body)));
}
