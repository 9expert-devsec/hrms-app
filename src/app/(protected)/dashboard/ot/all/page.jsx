import { Suspense } from "react";
import { requirePage } from "@/lib/rbac/guard";
import OtAll from "../../../../../components/ot/OtAll";

export const metadata = { title: "OT ทั้งหมด" };

/** OT ทั้งหมด (round 45): everyone's OT, HR and superadmin (`ot_all`). */
export default async function OtAllPage() {
  await requirePage("ot_all");
  return (
    <Suspense fallback={null}>
      <OtAll />
    </Suspense>
  );
}
