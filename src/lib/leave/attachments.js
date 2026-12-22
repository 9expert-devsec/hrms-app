/**
 * A leave's attachments as ONE list (round 58): the stored `attachments`
 * first, then the legacy `attachmentUrl` when it is not already among them.
 * The position in this list is what /api/leave/download takes (`?id=&i=`),
 * so the page and the server must both build it here. Browser-safe.
 */

const IMG_EXTS = [".jpg", ".jpeg", ".png", ".gif", ".webp"];

export function isImageUrl(url) {
  const lower = String(url || "").toLowerCase();
  return !!lower && IMG_EXTS.some((ext) => lower.includes(ext));
}

/** [{ url, name, type, size }] — the stored attachments, then the legacy URL. */
export function leaveAttachmentList(leave) {
  // No filtering: a position here must equal the position in `attachments`.
  const list = (Array.isArray(leave?.attachments) ? leave.attachments : []).map((a) => ({
    url: a?.url || "",
    name: a?.name || "",
    type: a?.type || (isImageUrl(a?.url) ? "image" : "document"),
    size: a?.size || 0,
  }));
  if (leave?.attachmentUrl && !list.some((a) => a.url === leave.attachmentUrl)) {
    list.push({ url: leave.attachmentUrl, name: "attachment", type: isImageUrl(leave.attachmentUrl) ? "image" : "document", size: 0 });
  }
  return list;
}

/** The download link of the attachment at `index` of a leave. */
export function attachmentDownloadHref(leaveId, index) {
  return `/api/leave/download?id=${encodeURIComponent(String(leaveId))}&i=${Number(index)}`;
}

/** `?i=` → a list position, or null. */
export function parseAttachmentIndex(v) {
  const s = String(v ?? "").trim();
  return /^\d{1,3}$/.test(s) ? Number(s) : null;
}
