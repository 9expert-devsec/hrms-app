import "server-only";
import WfhRequest from "@/models/WfhRequest";
import { notifyWfh } from "@/lib/wfh/notify";

/** The Work from home KIND for the shared approval engine (lib/approvalFlow/engine.js, cancel.js). */
export const WFH_ALREADY_ACTED = "คำขอนี้ถูกดำเนินการไปแล้ว";

export const wfhKind = {
  key: "wfh",
  Model: WfhRequest,
  msg: {
    notFound: "ไม่พบคำขอ Work from home",
    alreadyActed: WFH_ALREADY_ACTED,
    notApprover: "คุณไม่ใช่ผู้อนุมัติของคำขอนี้",
    ownStep1: "อนุมัติคำขอของตนเองไม่ได้",
    noAckTask: "ไม่มีงานรับทราบของคุณในคำขอนี้",
    ackClosed: "คำขอนี้ถูกส่งกลับหรือยกเลิกแล้ว จึงรับทราบไม่ได้",
    hrOwn: "คำขอของคุณเองต้องให้ผู้ลงนามฝ่ายบุคคลคนอื่นดำเนินการ",
    withdrawOnly: "ยกเลิกเองได้เฉพาะคำขอที่ยังไม่อนุมัติขั้นสุดท้าย",
    cancelOnlyApproved: "ขอยกเลิกได้เฉพาะคำขอที่อนุมัติแล้ว",
  },
  notify: notifyWfh,
  // Cancel after approval (round 48): the requester OR approver (1)/(2) —
  // "ผู้บังคับบัญชาสามารถแจ้งยกเลิกกับแผนกทรัพยากรบุคคลได้". Nothing to return.
  cancelRequestAllowed: (r) => r?.status === "approved",
  cancelByApprover: true,
};
