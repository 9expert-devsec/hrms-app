// GET /api/leave/download?id=<leave id>&i=<attachment position>[&view=1] —
// one attachment of a leave: the ONLY way a browser reads a leave file.
//
// Round 58: only for a caller who may open that leave (canSeeLeaveDocument
// with the leave, so approvers (1)/(2) and HR signers are covered); the file
// is found from the stored record, never from the request. Every failure —
// bad id, not allowed, no such attachment, a stored URL off our host — is
// the same 404.
//
// Round 59: new files are Cloudinary `authenticated`. The SERVER builds a
// short-lived signed request (utils.private_download_url, ~60 s) and streams
// the bytes back — it never redirects to it nor sends it to the browser.
// Older public files keep the round-58 path (their stored https URL).
// `&view=1` → inline, only for JPG / PNG / GIF / WEBP / PDF, Content-Type
// from the stored format (not from upstream); anything else is a download.
import mongoose from "mongoose";
import cloudinary from "@/lib/cloudinary";
import { requireAnyPageApi } from "@/lib/rbac/guard";
import { canSeeLeaveDocument } from "@/lib/rbac/leaveScope";
import dbConnect from "@/lib/mongoose";
import Leave from "@/models/Leave";
import Employee from "@/models/Employee";
import { VIEWABLE_CONTENT_TYPES, formatOf, parseAttachmentIndex, storedAttachmentList } from "@/lib/leave/attachments";

export const runtime = "nodejs";

const SIGNED_TTL_S = 60;
const notFound = () => Response.json({ ok: false, message: "ไม่พบไฟล์แนบ" }, { status: 404 });

/** The stored URL, if it is https on our Cloudinary host. */
function safeUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "res.cloudinary.com" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Fetch the bytes of one stored entry, or null. */
async function fetchStored(att) {
  if (att.delivery === "authenticated") {
    if (!att.publicId || !["image", "raw"].includes(att.resourceType)) return null;
    const signed = cloudinary.utils.private_download_url(att.publicId, att.resourceType === "raw" ? "" : att.format || "", {
      resource_type: att.resourceType,
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + SIGNED_TTL_S,
    });
    const res = await fetch(signed, { cache: "no-store" });
    return res.ok ? res : null;
  }
  // Older public files (round 58 path).
  const url = safeUrl(att.url);
  if (!url) return null;
  let res = await fetch(url, { cache: "no-store" });
  // If direct URL fails, try with fl_attachment flag for raw files
  if (!res.ok && url.includes("/raw/upload/")) res = await fetch(url.replace("/raw/upload/", "/raw/upload/fl_attachment/"), { cache: "no-store" });
  return res.ok ? res : null;
}

export async function GET(req) {
  // Any signed-in user; who may read THIS leave is decided per leave below.
  const gate = await requireAnyPageApi(["dashboard", "self_leave_document", "self_leave_history", "leave_approve"]);
  if (gate.res) return gate.res;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const index = parseAttachmentIndex(searchParams.get("i"));
  const view = searchParams.get("view") === "1";
  // The old ?url= form is gone: without an id and a position nothing is served.
  if (!id || !mongoose.isValidObjectId(id) || index === null) return notFound();

  let att;
  try {
    await dbConnect();
    const leave = await Leave.findById(id).select("userId employeeId approver1Id approver2Id attachments attachmentUrl").lean();
    if (!leave) return notFound();
    const owner = leave.employeeId ? await Employee.findById(leave.employeeId).select("_id department departmentId").lean() : null;
    if (!(await canSeeLeaveDocument(gate.session, { ownerUserId: leave.userId, employee: owner || { _id: leave.employeeId }, leave }))) return notFound();
    att = storedAttachmentList(leave)[index];
  } catch (err) {
    console.error("GET /api/leave/download error:", err?.message);
    return Response.json({ ok: false, message: "ดาวน์โหลดไม่สำเร็จ" }, { status: 500 });
  }
  if (!att) return notFound();

  try {
    const upstream = await fetchStored(att);
    if (!upstream) return notFound();
    const buffer = await upstream.arrayBuffer();
    const format = formatOf(att);
    const inlineType = VIEWABLE_CONTENT_TYPES[format];
    const inline = view && !!inlineType;
    const filename = att.name || "document";
    return new Response(buffer, {
      headers: {
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Content-Type": inlineType || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("Download proxy error:", err?.message);
    return Response.json({ ok: false, message: "ดาวน์โหลดไม่สำเร็จ" }, { status: 500 });
  }
}
