import mongoose, { Schema } from "mongoose";
import { HISTORY_ACTIONS } from "@/lib/leave/flow";
import { OT_REQUEST_STATUSES } from "@/lib/ot/requestRules";

/**
 * An OT REQUEST (round 53, ขอทำ OT): permission to work OT on a Saturday,
 * Sunday or holiday, approved by the employee's OT approver
 * (lib/ot/approvers.js). NOT the OT record (lib/models/OTRequest.js, hours
 * actually worked). Its own collection.
 *
 * Writes: lib/ot/requests.js (submit / edit / cancel / change day) and the
 * shared approval engine (lib/approvalFlow/engine.js) with the OT kind
 * (finalAtStep1, no signature): approver (1) or (2) — the first to act
 * decides and approval is final. No HR step, no รับทราบ. The step / history /
 * revision fields have WfhRequest's shape so the engine and อนุมัติคำขอ work
 * on it unchanged; hrStep / step1Ack stay null.
 */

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

/** HISTORY_ACTIONS (leave / WFH) + "cancelled" (owner cancels an approved request) + "replaced" (เปลี่ยนวัน). */
export const OT_HISTORY_ACTIONS = [...HISTORY_ACTIONS, "cancelled", "replaced"];

const HistorySchema = new Schema(
  {
    action: { type: String, enum: OT_HISTORY_ACTIONS, required: true },
    byUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    at: { type: Date, default: Date.now },
    note: { type: String, default: "" },
    revision: { type: Number, default: null },
    step: { type: Number, default: null },
    selfApproved: { type: Boolean, default: false },
  },
  { _id: false }
);

const OtWorkRequestSchema = new Schema(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },

    date: { type: Date, required: true }, // UTC midnight of the Bangkok date (date-only)
    startTime: { type: String, required: true }, // "HH:MM"
    endTime: { type: String, required: true }, // after startTime, same day
    hours: { type: Number, required: true }, // 0.5–12, 0.5 steps, ≤ end − start
    work: { type: String, required: true }, // งานที่จะทำ, plain text ≤ 1000
    dayReason: { type: String, default: "" }, // snapshot: "วันเสาร์" / "วันหยุด: วันสิ้นปี"
    backdated: { type: Boolean, default: false }, // date before today at submit

    approver1Id: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
    approver2Id: { type: Schema.Types.ObjectId, ref: "Employee", default: null },
    autoApproved: { type: Boolean, default: false },

    // เปลี่ยนวัน: the new request names the one it replaces (and why); the old one is cancelled and names its replacement.
    replacesId: { type: Schema.Types.ObjectId, ref: "OtWorkRequest", default: null },
    replacedById: { type: Schema.Types.ObjectId, ref: "OtWorkRequest", default: null },
    changeReason: { type: String, default: "" },

    status: { type: String, enum: OT_REQUEST_STATUSES, default: "pending_approval" },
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
    cancelledAt: { type: Date, default: null }, // an approved request cancelled by its owner
  },
  { timestamps: true }
);

OtWorkRequestSchema.index({ employeeId: 1, date: 1 });
OtWorkRequestSchema.index({ status: 1, approver1Id: 1 });
OtWorkRequestSchema.index({ status: 1, approver2Id: 1 });

export default mongoose.models.OtWorkRequest || mongoose.model("OtWorkRequest", OtWorkRequestSchema);
