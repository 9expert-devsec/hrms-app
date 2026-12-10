import { Suspense } from "react";
import { requirePage } from "@/lib/rbac/guard";
import WfhAll from "../../../../../components/wfh/WfhAll";

export const metadata = { title: "Work from home ทั้งหมด" };

/** Work from home ทั้งหมด (round 48): everyone's WFH, HR and superadmin (`wfh_all`). */
export default async function WfhAllPage() {
  await requirePage("wfh_all");
  return (
    <Suspense fallback={null}>
      <WfhAll />
    </Suspense>
  );
}
