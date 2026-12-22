import { Suspense } from "react";
import { requirePage } from "@/lib/rbac/guard";
import OffsiteAllList from "../../../../../components/offsite/OffsiteAllList";

export const metadata = { title: "คำขอทำงานนอกสถานที่ทั้งหมด" };

/** คำขอทำงานนอกสถานที่ทั้งหมด (offsite_hr). Suspense: the list reads its filters from the URL (round 55). */
export default async function OffsiteAllPage() {
  await requirePage("offsite_hr");
  return (
    <Suspense fallback={null}>
      <OffsiteAllList />
    </Suspense>
  );
}
