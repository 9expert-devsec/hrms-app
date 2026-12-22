import "server-only";
import OtWorkRequest from "@/models/OtWorkRequest";
import { notifyOt } from "@/lib/ot/notify";

/**
 * The OT request KIND for the shared approval engine (round 53): approver (1)
 * or (2), the first to act decides, and approval is FINAL (finalAtStep1) —
 * no HR step, no รับทราบ task, no signature. "ไม่อนุมัติ" is the engine's
 * `returned` (reason required).
 */
export const OT_ALREADY_ACTED = "คำขอนี้ถูกดำเนินการไปแล้ว";

export const otKind = {
  key: "ot",
  Model: OtWorkRequest,
  finalAtStep1: true,
  signature: false,
  msg: {
    notFound: "ไม่พบคำขอทำ OT",
    alreadyActed: OT_ALREADY_ACTED,
    notApprover: "คุณไม่ใช่ผู้อนุมัติของคำขอนี้",
    ownStep1: "อนุมัติคำขอของตนเองไม่ได้",
    noAckTask: "ไม่มีงานรับทราบของคุณในคำขอนี้",
    ackClosed: "คำขอนี้ถูกยกเลิกแล้ว",
    hrOwn: "คำขอทำ OT ไม่มีขั้นฝ่ายบุคคล",
    withdrawOnly: "ยกเลิกได้เฉพาะคำขอที่ยังไม่ถูกยกเลิก",
  },
  notify: notifyOt,
};
