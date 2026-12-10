// GET /api/wfh/history?year= — the caller's own WFH requests in a year.
import { wfhHistory } from "@/lib/wfh/requests";
import { SELF_PAGES, runWfh } from "@/lib/wfh/http";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const year = new URL(req.url).searchParams.get("year");
  return runWfh(SELF_PAGES, "GET /api/wfh/history", (session) => wfhHistory(session, year));
}
