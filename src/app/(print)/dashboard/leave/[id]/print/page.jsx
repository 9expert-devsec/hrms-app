// Printable leave form QF-HRD-001 — the same kind of page as the off-site
// print form: in the (print) route group, so no sidebar / topbar is rendered;
// one A4 sheet; "พิมพ์ / บันทึกเป็น PDF" is the browser's print dialog
// (PrintButton, enabled once LeavePrintFit has fitted the form). Access: any
// signed-in user through the middleware (lib/rbac/access.js LEAVE_PRINT_RE);
// who may see THIS leave is the round-42 document rule (lib/leave/document.js
// → canSeeLeaveDocument): anyone else gets a 404.
// Font: Angsana New from the user's machine (local()) — never bundled.
// Suspense: the form carries its signatures as data URLs (see the off-site
// print page for why the boundary keeps hydration from bailing out).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import mongoose from "mongoose";
import { requireAnyPage } from "@/lib/rbac/guard";
import dbConnect from "@/lib/mongoose";
import Leave from "@/models/Leave";
import { LeaveError } from "@/lib/leave/requests";
import { leaveCode, leaveDocument } from "@/lib/leave/document";
import LeaveFormQF, { LEAVE_PRINT_CSS } from "../../../../../../components/leave/LeaveFormQF";
import LeavePrintFit from "../../../../../../components/leave/LeavePrintFit";
import PrintButton from "../../../../../../components/offsite/PrintButton";

export const dynamic = "force-dynamic";

/** The page title is the PDF's default file name: "ใบลา LV-2569-1A2B". */
export async function generateMetadata({ params }) {
  try {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return { title: "ใบลา" };
    await dbConnect();
    const l = await Leave.findById(id).select("_id fiscalYear startDate").lean();
    return { title: l ? `ใบลา ${leaveCode(l)}` : "ใบลา" };
  } catch {
    return { title: "ใบลา" };
  }
}

export default async function LeavePrintPage({ params }) {
  // Every role has `dashboard`; the per-leave rule below decides.
  const session = await requireAnyPage(["dashboard", "self_leave_document"]);
  const { id } = await params;
  await dbConnect();

  let doc;
  try {
    doc = await leaveDocument(session, id);
  } catch (e) {
    if (e instanceof LeaveError && e.status === 404) notFound();
    throw e;
  }

  return (
    <Suspense>
      <div className="pf-screen">
        <style>{LEAVE_PRINT_CSS}</style>
        <div className="pf-toolbar no-print">
          <Link href={`/dashboard/leave/document?id=${doc._id}`} className="touch-44 inline-flex items-center" style={{ color: "#5E6A7E" }}>
            ← กลับไปหน้าเอกสาร
          </Link>
          <PrintButton />
        </div>
        <LeavePrintFit version={`${doc.status}-${doc.revision}`} />
        <LeaveFormQF form={doc.form} hoursPerDay={doc.hoursPerDay} />
      </div>
    </Suspense>
  );
}
