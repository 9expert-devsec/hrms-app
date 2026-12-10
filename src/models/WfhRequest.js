import mongoose, { Schema } from "mongoose";
import { LEAVE_STATUSES, HISTORY_ACTIONS } from "@/lib/leave/flow";
import { LEAVE_UNITS, HALF_DAY_PERIODS } from "@/lib/leave/countLeave";
import { WFH_REASON_TYPES } from "@/lib/wfh/rules";

/**
 * A Work from home request (round 47) — paper form "แบบฟอร์มขออนุญาต
 * ปฏิบัติงานแบบ Work From Home (WFH)". NOT a leave: no type, quota or fiscal
 * year. Writes: lib/wfh/requests.js (submit / resubmit / withdraw) and the
 * shared approval engine (lib/approvalFlow/engine.js) with the WFH kind.
 * The unit, step and status fields have the leave's names and meanings, so
 * the engine and the approval page treat both kinds the same.
 */

/** One approval step — same shape as Leave's (models/Leave.js). */
const StepSchema = new Schema(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, default: "" },
    signature: { type: String, default: "" },
    note: { type: String, default: "" },
    at: { type: Date, default: null },
    auto: { type: Boolean, default: false },
    role: { type: String, enum: ["approver1", "approver2", "hr"] },
    decision: { type: String, enum: ["approved", "returned"] },
    expectedBy: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
    expectedRole: { type: String, enum: ["approver1", "approver2"] },
    selfApproved: { type: Boolean, default: false },
  },
  { _id: false }
);

const HistorySchema = new Schema(
  {
    action: { type: String, enum: HISTORY_ACTIONS, required: true },
    byUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    at: { type: Date, default: Date.now },
    note: { type: String, default: "" },
    revision: { type: Number, default: null },
    step: { type: Number, default: null },
    selfApproved: { type: Boolean, default: false },
  },
  { _id: false }
);

const WfhRequestSchema = new Schema(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },

    // Same units and counting as leave (lib/leave/countLeave.js).
    unit: { type: String, enum: LEAVE_UNITS, required: true },
    halfDayPeriod: { type: String, enum: HALF_DAY_PERIODS },
    startTime: { type: String },
    endTime: { type: String },
    startDate: { type: Date, required: true }, // UTC midnight of the Bangkok date
    endDate: { type: Date, required: true },
    totalHours: { type: Number, required: true },
    excludedDates: [{ _id: false, date: { type: Date }, reason: { type: String } }],

    // "สาเหตุเนื่องจาก" — one of the paper's three boxes + its dotted line.
    reasonType: { type: String, enum: WFH_REASON_TYPES, required: true },
    reasonDetail: { type: String, required: true },
    // "ปฏิบัติงานแบบ WFH ณ ที่อยู่"
    workAddress: { type: String, required: true },
    // "ช่องทางติดต่อ ประสานงาน รายงานความคืบหน้า" — at least one.
    contactPhone: { type: String, default: "" },
    contactLine: { type: String, default: "" },
    contactOther: { type: String, default: "" },

    subject: { type: String, default: "" }, // เรื่อง (fixed: lib/wfh/rules.js WFH_SUBJECT)
    addressedTo: { type: String, default: "" }, // เรียน: approver (1), or "ฝ่ายบุคคล" (auto-approve)
    employeeSignature: { type: String },
    approver1Id: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
    approver2Id: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
    autoApproved: { type: Boolean, default: false },

    status: { type: String, enum: LEAVE_STATUSES, default: "pending_approval" },
    revision: { type: Number, default: 1 },
    history: { type: [HistorySchema], default: [] },
    step1: { type: StepSchema, default: null },
    step1Ack: { type: StepSchema, default: null },
    hrStep: { type: StepSchema, default: null },
    returnInfo: {
      type: new Schema(
        { step: Number, byUserId: { type: Schema.Types.ObjectId, ref: "User" }, byName: String, at: Date, reason: String },
        { _id: false }
      ),
      default: null,
    },
    withdrawnAt: { type: Date, default: null },
    // Cancelling after final approval (round 48; lib/approvalFlow/cancel.js): the
    // requester OR approver (1)/(2) asks, an HR signer decides. Same shape as
    // Leave.cancelRequest, plus who asked.
    cancelRequest: {
      type: new Schema(
        {
          requestedBy: { type: Schema.Types.ObjectId, ref: "User" },
          requestedByEmployeeId: { type: Schema.Types.ObjectId, ref: "Employee" },
          requestedByName: String,
          requestedByRole: { type: String, enum: ["owner", "approver1", "approver2"] },
          requestedAt: Date,
          reason: String,
          decidedBy: { type: Schema.Types.ObjectId, ref: "User" },
          decidedByEmployeeId: { type: Schema.Types.ObjectId, ref: "Employee" },
          decidedByName: String,
          decidedAt: Date,
          decision: { type: String, enum: ["approved", "rejected"] },
          note: String,
          selfApproved: { type: Boolean, default: false },
        },
        { _id: false }
      ),
      default: null,
    },
  },
  { timestamps: true }
);

WfhRequestSchema.index({ employeeId: 1, startDate: 1 });

export default mongoose.models.WfhRequest || mongoose.model("WfhRequest", WfhRequestSchema);
