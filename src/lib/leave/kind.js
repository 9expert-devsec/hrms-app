import "server-only";
import Leave from "@/models/Leave";
import { notifyLeave } from "@/lib/leave/notify";
import { fiscalYearStats } from "@/lib/leave/stats";
import { cancelRequestAllowed } from "@/lib/leave/cancelRules";

/**
 * The leave KIND for the shared approval engine (lib/approvalFlow/engine.js).
 * The messages are the leave flow's own, word for word (round 41); the HR
 * approval freezes the form's stats (lib/leave/document.js).
 */
export const ALREADY_ACTED = "ใบลานี้ถูกดำเนินการไปแล้ว";

export const leaveKind = {
  key: "leave",
  Model: Leave,
  msg: {
    notFound: "ไม่พบใบลา",
    alreadyActed: ALREADY_ACTED,
    notApprover: "คุณไม่ใช่ผู้อนุมัติของใบลานี้",
    ownStep1: "อนุมัติใบลาของตนเองไม่ได้",
    noAckTask: "ไม่มีงานรับทราบของคุณในใบลานี้",
    ackClosed: "ใบลานี้ถูกส่งกลับหรือยกเลิกแล้ว จึงรับทราบไม่ได้",
    hrOwn: "ใบลาของคุณเองต้องให้ผู้ลงนามฝ่ายบุคคลคนอื่นดำเนินการ",
    withdrawOnly: "ยกเลิกเองได้เฉพาะใบลาที่ยังไม่อนุมัติขั้นสุดท้าย",
    cancelOnlyApproved: "ขอยกเลิกได้เฉพาะใบลาที่อนุมัติแล้ว",
  },
  notify: notifyLeave,
  // Cancel after approval (round 42; shared flow lib/approvalFlow/cancel.js): the owner only, A6.
  cancelRequestAllowed,
  cancelByApprover: false,
  // The form's HR stats are frozen as of this decision (lib/leave/document.js).
  hrApprovedExtra: async (leave) => ({ hrStats: await fiscalYearStats(leave) }),
};
