// /dashboard/ot/request — ขอทำ OT (round 53): ask permission to work OT on a
// weekend or holiday; approved on อนุมัติคำขอ. ?date=YYYY-MM-DD pre-selects the day.
import { Suspense } from "react";
import { requirePage } from "@/lib/rbac/guard";
import OtRequestClient from "../../../../../components/ot/OtRequestClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "ขอทำ OT" };

export default async function OtRequestPage() {
  await requirePage("self_ot_request");
  return (
    <Suspense fallback={null}>
      <OtRequestClient />
    </Suspense>
  );
}
