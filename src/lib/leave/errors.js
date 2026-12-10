/**
 * The error the leave and WFH request / approval code throws (round 47: its
 * own module so lib/approvalFlow and the kind adapters can import it without
 * an import cycle; lib/leave/requests.js re-exports it under the same name).
 * `status` is the HTTP status, `field` the form field it is about.
 */
export class LeaveError extends Error {
  constructor(message, status = 400, field = undefined) {
    super(message);
    this.status = status;
    this.field = field;
  }
}
