/**
 * A leave's attachments as ONE list (round 58): the stored `attachments`
 * first, then the legacy `attachmentUrl` when it is not already among them.
 * The position in this list is what /api/leave/download takes (`?id=&i=`)
 * and what a resubmit keeps (`{ keep: position }`), so the pages and the
 * server all build it here. Browser-safe.
 *
 * Round 59: new files are Cloudinary `authenticated` (delivery
 * "authenticated", no URL stored). No API response carries a URL or a
 * public id any more — clients get publicAttachmentList() only.
 */

const IMG_EXTS = [".jpg", ".jpeg", ".png", ".gif", ".webp"];

export function isImageUrl(url) {
  const lower = String(url || "").toLowerCase();
  return !!lower && IMG_EXTS.some((ext) => lower.includes(ext));
}

/** Formats that may be shown inline (`&view=1`), with the Content-Type sent for them. */
export const VIEWABLE_CONTENT_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", pdf: "application/pdf" };

const extOf = (s) => {
  const m = String(s || "").split(/[?#]/)[0].match(/\.([a-z0-9]{1,5})$/i);
  return m ? m[1].toLowerCase() : "";
};

/** The file format of a stored entry: its stored format, else the extension of its public id / URL / name. */
export function formatOf(entry) {
  return String(entry?.format || "").toLowerCase() || extOf(entry?.publicId) || extOf(entry?.url) || extOf(entry?.name);
}

/**
 * SERVER: the stored entries in list order — the attachment subdocuments as
 * plain objects (URL / public id included), then the legacy URL as an entry.
 */
export function storedAttachmentList(leave) {
  const raw = Array.isArray(leave?.attachments) ? leave.attachments : [];
  // No filtering: a position here must equal the position in `attachments`.
  const list = raw.map((a) => {
    const o = a && typeof a.toObject === "function" ? a.toObject() : { ...(a || {}) };
    delete o._id;
    return o;
  });
  if (leave?.attachmentUrl && !list.some((a) => a.url === leave.attachmentUrl)) {
    list.push({ url: leave.attachmentUrl, name: "attachment", type: isImageUrl(leave.attachmentUrl) ? "image" : "document", size: 0 });
  }
  return list;
}

/** What a client may see of one entry: never its URL or public id. */
function publicEntry(a, position) {
  const format = formatOf(a);
  const type = a?.type === "image" || a?.type === "document" ? a.type : VIEWABLE_CONTENT_TYPES[format]?.startsWith("image/") ? "image" : "document";
  return { position, name: a?.name || "", type, size: Number(a?.size) > 0 ? Number(a.size) : 0, format, viewable: !!VIEWABLE_CONTENT_TYPES[format] };
}

/** CLIENT-SAFE: [{ position, name, type, size, format, viewable }]. */
export function publicAttachmentList(leave) {
  return storedAttachmentList(leave).map(publicEntry);
}

/** A leave document for a JSON response: attachments as the client-safe list, no attachmentUrl. */
export function sanitizeLeaveAttachments(leave) {
  if (!leave) return leave;
  const plain = typeof leave.toObject === "function" ? leave.toObject() : { ...leave };
  plain.attachments = publicAttachmentList(plain);
  delete plain.attachmentUrl;
  return plain;
}

/**
 * Browser-side list for older callers: entries as given (already
 * client-safe), positions filled in when missing.
 */
export function leaveAttachmentList(leave) {
  const list = Array.isArray(leave?.attachments) ? leave.attachments : [];
  return list.map((a, i) => ({ ...a, position: Number.isInteger(a?.position) ? a.position : i }));
}

/** The download link of the attachment at `index` of a leave; `view`: inline (images / PDF only — the server decides). */
export function attachmentDownloadHref(leaveId, index, { view = false } = {}) {
  return `/api/leave/download?id=${encodeURIComponent(String(leaveId))}&i=${Number(index)}${view ? "&view=1" : ""}`;
}

/** `?i=` → a list position, or null. */
export function parseAttachmentIndex(v) {
  const s = String(v ?? "").trim();
  return /^\d{1,3}$/.test(s) ? Number(s) : null;
}
