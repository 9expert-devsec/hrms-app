// /dashboard/leave/approve — อนุมัติคำขอ (round 41; round 47: leave AND Work
// from home): approver (1)/(2) approve or return, the other one
// acknowledges, an HR signer signs the HR step.
// ?tab=approve|acknowledge|hr|done&id=<id>&kind=leave|wfh|ot opens a tab / one
// request; ?type=leave|wfh|ot filters the list (read from the URL only). Round 53: OT requests.
// Opening the page: canOpenLeaveApproval (leave_approve, a department head,
// or someone the flow names); every list and action is decided by the
// request itself (lib/approvalFlow).
import { Suspense } from "react";
import { requirePage } from "@/lib/rbac/guard";
import { PAGE, PAGE_BG } from "../../../../../components/hr/hrUi";
import ApproveClient from "./ApproveClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "อนุมัติคำขอ" };

export default async function LeaveApprovePage({ searchParams }) {
  await requirePage("leave_approve");
  const sp = await searchParams;
  const tab = typeof sp?.tab === "string" ? sp.tab : null;
  const id = typeof sp?.id === "string" ? sp.id : null;
  const kind = ["wfh", "ot"].includes(sp?.kind) ? sp.kind : "leave";
  return (
    <div className={PAGE} style={PAGE_BG}>
      <div className="mx-auto max-w-[1360px]">
        <Suspense fallback={null}>
          <ApproveClient initialTab={tab} initialId={id} initialKind={kind} />
        </Suspense>
      </div>
    </div>
  );
}
