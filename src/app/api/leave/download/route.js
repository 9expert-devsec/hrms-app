// GET /api/leave/download?id=<leave id>&i=<attachment position> — one
// attachment of a leave, proxied from Cloudinary (round 58). Only for a
// caller who may open that leave (canSeeLeaveDocument with the leave, so
// approvers (1)/(2) and HR signers are covered); the URL is read from the
// stored record, never from the request. Every failure — bad id, not
// allowed, no such attachment, a stored URL off our host — is the same 404.
import mongoose from "mongoose";
import { requireAnyPageApi } from "@/lib/rbac/guard";
import { canSeeLeaveDocument } from "@/lib/rbac/leaveScope";
import dbConnect from "@/lib/mongoose";
import Leave from "@/models/Leave";
import Employee from "@/models/Employee";
import { leaveAttachmentList, parseAttachmentIndex } from "@/lib/leave/attachments";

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

export async function GET(req) {
  // Any signed-in user; who may read THIS leave is decided per leave below.
  const gate = await requireAnyPageApi(["dashboard", "self_leave_document", "self_leave_history", "leave_approve"]);
  if (gate.res) return gate.res;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const index = parseAttachmentIndex(searchParams.get("i"));
  // The old ?url= form is gone: without an id and a position nothing is served.
  if (!id || !mongoose.isValidObjectId(id) || index === null) return notFound();

  let att;
  try {
    await dbConnect();
    const leave = await Leave.findById(id).select("userId employeeId approver1Id approver2Id attachments attachmentUrl").lean();
    if (!leave) return notFound();
    const owner = leave.employeeId ? await Employee.findById(leave.employeeId).select("_id department departmentId").lean() : null;
    if (!(await canSeeLeaveDocument(gate.session, { ownerUserId: leave.userId, employee: owner || { _id: leave.employeeId }, leave }))) return notFound();
    att = leaveAttachmentList(leave)[index];
  } catch (err) {
    console.error("GET /api/leave/download error:", err);
    return Response.json({ ok: false, message: "ดาวน์โหลดไม่สำเร็จ" }, { status: 500 });
  }
  const url = att && safeUrl(att.url);
  if (!url) return notFound();
  const filename = att.name || "document";

  try {
    // Server-to-server fetch from Cloudinary
    let response = await fetch(url);

    // If direct URL fails, try with fl_attachment flag for raw files
    if (!response.ok && url.includes("/raw/upload/")) {
      response = await fetch(url.replace("/raw/upload/", "/raw/upload/fl_attachment/"));
    }

    if (!response.ok) return notFound();

    const buffer = await response.arrayBuffer();
    return new Response(buffer, {
      headers: {
        "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
        "Content-Type": response.headers.get("content-type") || "application/octet-stream",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("Download proxy error:", err);
    return Response.json({ ok: false, message: "ดาวน์โหลดไม่สำเร็จ" }, { status: 500 });
  }
}
