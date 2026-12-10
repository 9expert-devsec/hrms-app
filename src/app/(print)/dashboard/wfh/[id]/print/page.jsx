// Printable WFH form (round 48) — the leave print page's twin: the (print)
// route group (no shell), one A4 sheet, PrintButton once LeavePrintFit has
// fitted it (the sheet carries .lf-doc). Access: the WFH document rule
// (lib/wfh/document.js); anyone else gets a 404. Font: Angsana New from the
// machine (local()).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import mongoose from "mongoose";
import { requireAnyPage } from "@/lib/rbac/guard";
import dbConnect from "@/lib/mongoose";
import WfhRequest from "@/models/WfhRequest";
import { LeaveError } from "@/lib/leave/errors";
import { wfhCode, wfhDocument } from "@/lib/wfh/document";
import WfhFormPaper, { WFH_PRINT_CSS } from "../../../../../../components/wfh/WfhFormPaper";
import LeavePrintFit from "../../../../../../components/leave/LeavePrintFit";
import PrintButton from "../../../../../../components/offsite/PrintButton";

export const dynamic = "force-dynamic";

/** The page title is the PDF's default file name: "WFH WFH-2569-1A2B". */
export async function generateMetadata({ params }) {
  try {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return { title: "WFH" };
    await dbConnect();
    const r = await WfhRequest.findById(id).select("_id startDate").lean();
    return { title: r ? `WFH ${wfhCode(r)}` : "WFH" };
  } catch {
    return { title: "WFH" };
  }
}

export default async function WfhPrintPage({ params }) {
  const session = await requireAnyPage(["dashboard", "self_wfh"]);
  const { id } = await params;
  await dbConnect();
  let doc;
  try {
    doc = await wfhDocument(session, id);
  } catch (e) {
    if (e instanceof LeaveError && e.status === 404) notFound();
    throw e;
  }
  return (
    <Suspense>
      <div className="pf-screen">
        <style>{WFH_PRINT_CSS}</style>
        <div className="pf-toolbar no-print">
          <Link href={`/dashboard/wfh/${doc._id}`} className="touch-44 inline-flex items-center" style={{ color: "#5E6A7E" }}>
            ← กลับไปหน้าแบบฟอร์ม
          </Link>
          <PrintButton />
        </div>
        <LeavePrintFit version={`${doc.status}-${doc.revision}`} />
        <WfhFormPaper form={doc.form} hoursPerDay={doc.hoursPerDay} />
      </div>
    </Suspense>
  );
}
