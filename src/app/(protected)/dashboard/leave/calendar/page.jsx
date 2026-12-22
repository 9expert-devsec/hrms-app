import { Suspense } from "react";
import { requirePage } from "@/lib/rbac/guard";
import LeaveCalendar from "../../../../../components/leave/LeaveCalendar";

export const metadata = { title: "ปฏิทินการลา" };

/** ปฏิทินการลา (round 56 redesign, `leave_calendar`). Suspense: the month and filters are read from the URL. */
export default async function LeaveCalendarPage() {
  await requirePage("leave_calendar");
  return (
    <Suspense fallback={null}>
      <LeaveCalendar />
    </Suspense>
  );
}
