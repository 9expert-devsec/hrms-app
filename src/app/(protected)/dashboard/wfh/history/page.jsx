// /dashboard/wfh/history — the caller's Work from home requests by year (round 47).
import { requirePage } from "@/lib/rbac/guard";
import { PAGE, PAGE_BG } from "../../../../../components/hr/hrUi";
import WfhHistoryClient from "../../../../../components/wfh/WfhHistoryClient";

export const metadata = { title: "คำขอ Work from home ทั้งหมดของฉัน" };

export default async function WfhHistoryPage() {
  await requirePage("self_wfh");
  return (
    <div className={PAGE} style={PAGE_BG}>
      <div className="mx-auto max-w-[1000px]">
        <WfhHistoryClient />
      </div>
    </div>
  );
}
