"use client";

/**
 * ขอยกเลิก Work from home (round 48): the requester, or approver (1)/(2) as
 * the supervisor, asks; an HR signer decides. Reason required.
 */
import { useState } from "react";
import { Info, Loader2 } from "lucide-react";
import { BTN_DANGER, BTN_SECONDARY, INPUT, NAVY, SLATE } from "../hr/hrUi";
import Dialog from "../../app/(protected)/dashboard/leave/settings/ui/Dialog";

export default function WfhCancelDialog({ requestId, summary, byApprover, ownerName, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const missing = tried && !reason.trim();

  const send = async () => {
    setTried(true);
    if (!reason.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/wfh/${requestId}/cancel-request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: reason.trim() }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.message || "ส่งคำขอยกเลิกไม่สำเร็จ");
      await onDone?.();
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="ขอยกเลิก Work from home"
      onClose={() => !busy && onClose()}
      testid="wfh-cancel-dialog"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={busy} className={BTN_SECONDARY}>ปิด</button>
          <button type="button" onClick={send} disabled={busy} className={BTN_DANGER} data-testid="wfh-cancel-send">
            {busy && <Loader2 size={15} className="animate-spin" aria-hidden />} ส่งคำขอยกเลิก
          </button>
        </>
      }
    >
      <p className="text-[13px]" style={{ color: SLATE }} data-testid="wfh-cancel-summary">{summary}</p>
      <p className="mt-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-[13px]" style={{ background: "#EFF5FF", color: "#0047C7" }}>
        <Info size={15} className="mt-0.5 shrink-0" aria-hidden />
        {byApprover ? `ในฐานะผู้บังคับบัญชา คุณแจ้งยกเลิก WFH ของ ${ownerName} ได้ — ฝ่ายบุคคลเป็นผู้อนุมัติ` : "คำขอนี้อนุมัติแล้ว — การยกเลิกต้องให้ฝ่ายบุคคลอนุมัติ"}
      </p>
      <label htmlFor="wfh-cancel-reason" className="mt-4 block text-[13px] font-medium" style={{ color: NAVY }}>
        เหตุผลที่ขอยกเลิก <span style={{ color: "#B91C1C" }}>*</span>
      </label>
      <textarea
        id="wfh-cancel-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={3}
        maxLength={1000}
        aria-invalid={missing || undefined}
        className={`${INPUT} mt-1 h-auto py-2.5`}
        style={missing ? { borderColor: "#F87171" } : undefined}
        data-testid="wfh-cancel-reason"
      />
      {missing && <p className="mt-1 text-[12px]" style={{ color: "#B91C1C" }}>กรุณาระบุเหตุผลที่ขอยกเลิก</p>}
      {error && <p role="alert" className="mt-2 text-[13px] font-medium" style={{ color: "#B91C1C" }}>{error}</p>}
    </Dialog>
  );
}
