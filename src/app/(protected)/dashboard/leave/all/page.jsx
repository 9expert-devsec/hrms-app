import { Suspense } from "react";
import { requirePage } from "@/lib/rbac/guard";
import LeaveAll from "../../../../../components/leave/LeaveAll";

export const metadata = { title: "การลาทั้งหมด" };

/** การลาทั้งหมด (round 55): everyone's leave for a period, HR and superadmin (`leave_all`). */
export default async function LeaveAllPage() {
  await requirePage("leave_all");
  return (
    <Suspense fallback={null}>
      <LeaveAll />
    </Suspense>
  );
}
