// GET /api/leave/calendar?year=YYYY&month=1-12 — ปฏิทินการลา (round 56, leave_calendar).
// The leaves in effect overlapping the month (approved, cancel_requested, legacy hod_approved), with
// the used / quota figure per counted day, and the month's holidays. No reason, attachments or signatures.
import { NextResponse } from "next/server";
import { leaveCalendar } from "@/lib/leave/calendar";
import { readCalendarParams } from "@/lib/leave/calendarRules";
import { runWfh } from "@/lib/wfh/http";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!/^\d{4}$/.test(sp.get("year") || "") || !/^(0?[1-9]|1[0-2])$/.test(sp.get("month") || "")) {
    return NextResponse.json({ ok: false, message: "ต้องระบุ month (1-12) และ year" }, { status: 400 });
  }
  const { year, month } = readCalendarParams(sp);
  return runWfh(["leave_calendar"], "GET /api/leave/calendar", (session) => leaveCalendar(session, { year, month }));
}
