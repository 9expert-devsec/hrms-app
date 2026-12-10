"use client";

/**
 * One WFH request (round 48): the form — the same sheet the print page
 * prints, zoomed to the column by LeavePrintFit — and the status panel
 * (timeline, print, ขอยกเลิก WFH). Mirrors the leave document page.
 * Phones: the panel above the paper.
 */
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Pencil, Printer, Undo2, X } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, FOCUS, LINE, MUTED, NAVY, SLATE } from "../hr/hrUi";
import LeavePrintFit from "../leave/LeavePrintFit";
import WfhFormPaper, { WFH_PRINT_CSS } from "./WfhFormPaper";
import WfhCancelDialog from "./WfhCancelDialog";
import { STATUS_CHIPS } from "@/lib/leave/flow";
import { formatLeaveAmount, thaiDateRange, thaiDateTime } from "@/lib/leave/format";

const GREEN = "#15803D";
const RED = "#B91C1C";
const BTN_REJECT = `inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#F87171] bg-white px-4 text-[14px] font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] disabled:opacity-50 ${FOCUS}`;

export default function WfhDocumentView({ doc }) {
  const router = useRouter();
  const f = doc.form;
  const amount = formatLeaveAmount(f.totalHours, { unit: f.unit, hoursPerDay: doc.hoursPerDay });
  const chip = STATUS_CHIPS[doc.status] || { label: doc.status, bg: "#EEF2F7", color: "#475569" };
  const [cancelOpen, setCancelOpen] = useState(false);
  const paperRef = useRef(null);

  return (
    <div className="mx-auto max-w-[1180px]" data-testid="wfh-document">
      <style>{WFH_PRINT_CSS}</style>
      <div className="mb-4">
        <p className="text-[12px]" style={{ color: SLATE }}>
          <Link href="/dashboard/wfh" className="hover:underline">Work from home</Link> › แบบฟอร์ม
        </p>
        <h1 className="text-[20px] font-bold md:text-[22px]" style={{ color: NAVY }} data-testid="wfh-document-code">แบบฟอร์ม WFH #{doc.code}</h1>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_296px] lg:items-start">
        <div ref={paperRef} className="order-2 min-w-0 lg:order-1" data-testid="wfh-document-paper">
          <LeavePrintFit fitTo={paperRef} version={`${doc.status}-${doc.revision}-${f.ack ? 1 : 0}`} />
          <WfhFormPaper form={f} hoursPerDay={doc.hoursPerDay} />
        </div>

        <aside className="order-1 rounded-[18px] bg-white p-5 lg:order-2" style={{ border: `1px solid ${LINE}` }} data-testid="wfh-document-panel">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold" style={{ color: NAVY }}>สถานะ</h2>
            <span className="rounded-full px-2.5 py-1 text-[12px] font-semibold" style={{ background: chip.bg, color: chip.color }} data-testid="wfh-document-status">{chip.label}</span>
          </div>

          <ol className="mt-4 space-y-3" data-testid="wfh-document-timeline">
            {doc.timeline.map((t, i) => (
              <li key={i} className="flex items-start gap-2.5" data-tone={t.tone}>
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full" style={{ background: t.tone === "returned" ? RED : GREEN }}>
                  {t.tone === "returned" ? <X size={14} color="#fff" strokeWidth={3} /> : <Check size={14} color="#fff" strokeWidth={3} />}
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold" style={{ color: t.tone === "returned" ? RED : NAVY }}>{t.label}</p>
                  <p className="text-[12px]" style={{ color: SLATE }}>{[t.name, thaiDateTime(t.at)].filter(Boolean).join(" · ")}</p>
                  {t.note && <p className="mt-0.5 break-words text-[12px]" style={{ color: t.tone === "returned" ? RED : SLATE }}>“{t.note}”</p>}
                </div>
              </li>
            ))}
          </ol>

          <hr className="my-4" style={{ borderColor: LINE }} />

          <div className="space-y-2.5">
            <Link href={`/dashboard/wfh/${doc._id}/print`} className={`${BTN_PRIMARY} w-full`} data-testid="wfh-document-print">
              <Printer size={16} /> พิมพ์ / บันทึก PDF
            </Link>
            {doc.canRequestCancel && (
              <button type="button" onClick={() => setCancelOpen(true)} className={BTN_REJECT} data-testid="wfh-document-cancel">
                <Undo2 size={16} /> ขอยกเลิก WFH
              </button>
            )}
            {(doc.canEdit || doc.canWithdraw) && (
              <Link href={`/dashboard/wfh?id=${doc._id}`} className={`${BTN_SECONDARY} w-full`} data-testid="wfh-document-edit">
                <Pencil size={16} /> {doc.canEdit ? "แก้ไขและส่งใหม่" : "เปิดในหน้าคำขอ (ยกเลิกคำขอ)"}
              </Link>
            )}
          </div>

          <p className="mt-4 text-[12px] leading-relaxed" style={{ color: MUTED }}>
            ขอยกเลิกได้เมื่ออนุมัติแล้ว — ผู้ขอหรือผู้บังคับบัญชาแจ้งได้ HR เป็นผู้อนุมัติการยกเลิก
          </p>
          <p className="mt-2 text-[12px]" style={{ color: MUTED }}>ผู้ขอ ผู้อนุมัติ (1)/(2) และ HR เปิดดูแบบฟอร์มนี้ได้</p>
        </aside>
      </div>

      {cancelOpen && (
        <WfhCancelDialog
          requestId={doc._id}
          summary={`${thaiDateRange(f.startDate, f.endDate)} · ${amount}`}
          byApprover={doc.viewerRole === "approver1" || doc.viewerRole === "approver2"}
          ownerName={doc.ownerName}
          onClose={() => setCancelOpen(false)}
          onDone={() => router.refresh()}
        />
      )}
    </div>
  );
}
