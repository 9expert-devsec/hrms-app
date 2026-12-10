import { requirePage } from "@/lib/rbac/guard";
import MyOt from "../../../../components/ot/MyOt";

export const metadata = { title: "OT ของฉัน" };

/** OT ของฉัน (round 45): every employee's own OT records. */
export default async function MyOtPage() {
  await requirePage("self_ot");
  return <MyOt />;
}
