// /dashboard/wfh — ขอ Work from home (round 47; paper form "แบบฟอร์มขออนุญาต
// ปฏิบัติงานแบบ Work From Home (WFH)"). ?id=<id>: one of the caller's own
// requests — returned → prefilled to resend; otherwise a read-only view.
import { requirePage } from "@/lib/rbac/guard";
import dbConnect from "@/lib/mongoose";
import { buildWfhContext } from "@/lib/wfh/requests";
import { LINE, NAVY, PAGE, PAGE_BG, SLATE } from "../../../../components/hr/hrUi";
import WfhRequestClient from "../../../../components/wfh/WfhRequestClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "ขอ Work from home" };

export default async function WfhPage({ searchParams }) {
  const session = await requirePage("self_wfh");
  await dbConnect();
  const sp = await searchParams;
  const ctx = await buildWfhContext(session, { id: typeof sp?.id === "string" ? sp.id : null });
  return (
    <div className={PAGE} style={PAGE_BG}>
      <div className="mx-auto max-w-[1360px]">
        {ctx.linked ? (
          <WfhRequestClient key={ctx.editing?._id || ctx.viewing?._id || "new"} ctx={ctx} />
        ) : (
          <div className="rounded-[18px] bg-white p-6" style={{ border: `1px solid ${LINE}` }}>
            <h2 className="text-[17px] font-bold" style={{ color: NAVY }}>ยังขอ Work from home ไม่ได้</h2>
            <p className="mt-1 text-[14px]" style={{ color: SLATE }}>บัญชีนี้ยังไม่ได้ผูกกับข้อมูลพนักงาน — ติดต่อฝ่ายบุคคล</p>
          </div>
        )}
      </div>
    </div>
  );
}
