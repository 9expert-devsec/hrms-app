import "server-only";
import { NextResponse } from "next/server";
import { requireAnyPageApi } from "@/lib/rbac/guard";
import dbConnect from "@/lib/mongoose";
import { leaveErrorResponse } from "@/lib/leave/requests";

/**
 * Thin WFH route handler: guard (any of `pages`), dbConnect, run `fn(session)`,
 * JSON { ok: true, ...result }; a LeaveError → its status and Thai message
 * (the shared engine throws the same error for both kinds).
 */
export async function runWfh(pages, tag, fn, { status = 200 } = {}) {
  try {
    const gate = await requireAnyPageApi(pages);
    if (gate.res) return gate.res;
    await dbConnect();
    return NextResponse.json({ ok: true, ...(await fn(gate.session)) }, { status, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const { body, status: code } = leaveErrorResponse(err, tag);
    return NextResponse.json(body, { status: code });
  }
}

/** The approval actions: same gate as the leave ones (any signed-in user; the request decides). */
export const APPROVER_PAGES = ["dashboard", "leave_approve"];
/** The requester's own actions. */
export const SELF_PAGES = ["self_wfh"];

/** { _id, status, revision } of a saved request. */
export const brief = (r) => ({ request: { _id: String(r._id), status: r.status, revision: r.revision } });
