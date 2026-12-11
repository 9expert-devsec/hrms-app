import mongoose from 'mongoose'

/**
 * An OT RECORD (round 45) — logged by the employee, done once saved: no
 * approval, no email (lib/ot/rules.js, lib/ot/records.js). The model keeps
 * its old name and collection.
 *
 *   date     Bangkok calendar date, stored as UTC midnight (the leave
 *            convention: lib/leave/countLeave.js keyToDate)
 *   hours    0.5–12, in 0.5 steps
 *   tasks    "งานที่ทำ", one string per line (at least one — checked in lib/ot);
 *            since round 49 derived from tasksHtml (plain text for the export)
 *   createdBy / updatedBy  User ids (updatedBy: who last edited — HR may edit
 *            someone else's entry)
 *
 * Records written before round 45 have `reason` instead of tasks (shown as
 * one task) and the removed approval fields status / approverId /
 * approverNote / approvedAt, which stay in those documents untouched and
 * are ignored.
 */
const OTRequestSchema = new mongoose.Schema({
  employeeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  date: { type: Date, required: true },
  hours: {
    type: Number,
    required: true,
    min: 0.5,
    max: 12
  },
  tasks: { type: [String], default: undefined },
  // Round 49: "งานที่ทำ" as rich text (the editor's subset), SANITISED on the
  // server on every write (lib/ot/richText.js); `tasks` is derived from it.
  // Records before round 49 have no tasksHtml and render from `tasks` / `reason`.
  tasksHtml: { type: String, default: undefined },
  // Before round 45: the free-text reason. Read-only now.
  reason: { type: String },

  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true })

OTRequestSchema.index({ employeeId: 1, date: -1 })

export default mongoose.models.OTRequest ||
  mongoose.model('OTRequest', OTRequestSchema)
