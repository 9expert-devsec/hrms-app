import { Suspense } from "react";
import { requirePage } from "@/lib/rbac/guard";
import MyOt from "../../../../components/ot/MyOt";

export const metadata = { title: "OT ของฉัน" };

/** OT ของฉัน (round 45): every employee's own OT records. Suspense: MyOt reads ?fromRequest= (round 54). */
export default async function MyOtPage() {
  await requirePage("self_ot");
  return (
    <Suspense fallback={null}>
      <MyOt />
    </Suspense>
  );
}
