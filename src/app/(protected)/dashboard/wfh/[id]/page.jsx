// /dashboard/wfh/[id] — one WFH request: the form (the same sheet the print
// page prints) and the status panel (round 48). Access: the requester,
// approver (1)/(2), HR signers, wfh_all (lib/wfh/document.js); anyone else 404.
import { requireAnyPage } from "@/lib/rbac/guard";
import dbConnect from "@/lib/mongoose";
import { LeaveError } from "@/lib/leave/errors";
import { wfhDocument } from "@/lib/wfh/document";
import { LINE, NAVY, PAGE, PAGE_BG, SLATE } from "../../../../../components/hr/hrUi";
import WfhDocumentView from "../../../../../components/wfh/WfhDocumentView";

export const dynamic = "force-dynamic";
export const metadata = { title: "แบบฟอร์ม Work from home" };

export default async function WfhDocumentPage({ params }) {
  const session = await requireAnyPage(["dashboard", "self_wfh"]);
  const { id } = await params;
  await dbConnect();
  let doc;
  try {
    doc = await wfhDocument(session, id);
  } catch (e) {
    // The protected layout streams (Suspense), so notFound() here would leave an
    // empty main area: say it instead. The print route (no shell) answers a real 404.
    if (e instanceof LeaveError && e.status === 404) {
      return (
        <div className={PAGE} style={PAGE_BG}>
          <div className="mx-auto max-w-[640px] rounded-[18px] bg-white p-6" style={{ border: `1px solid ${LINE}` }} data-testid="wfh-document-notfound">
            <h1 className="text-[18px] font-bold" style={{ color: NAVY }}>ไม่พบคำขอ Work from home</h1>
            <p className="mt-1 text-[14px]" style={{ color: SLATE }}>ไม่พบคำขอนี้ หรือคุณไม่มีสิทธิ์ดูแบบฟอร์มนี้ (404)</p>
          </div>
        </div>
      );
    }
    throw e;
  }
  return (
    <div className={PAGE} style={PAGE_BG}>
      <WfhDocumentView doc={doc} />
    </div>
  );
}
