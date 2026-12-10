// POST /api/wfh/[id]/withdraw — the owner cancels before final approval (→ cancelled).
import { withdrawWfh } from "@/lib/wfh/requests";
import { SELF_PAGES, brief, runWfh } from "@/lib/wfh/http";

export async function POST(req, { params }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  return runWfh(SELF_PAGES, "POST /api/wfh/[id]/withdraw", async (session) => brief(await withdrawWfh(session, id, { note: body?.note })));
}
