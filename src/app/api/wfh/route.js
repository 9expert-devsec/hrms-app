// POST /api/wfh — submit a Work from home request (lib/wfh/requests.js).
import { submitWfh } from "@/lib/wfh/requests";
import { SELF_PAGES, brief, runWfh } from "@/lib/wfh/http";

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  return runWfh(SELF_PAGES, "POST /api/wfh", async (session) => brief(await submitWfh(session, body)), { status: 201 });
}
