import crypto from "node:crypto";
import cloudinary from "@/lib/cloudinary";
import { requireSessionAPI } from "@/lib/authz";
import { checkUpload, tooLargeRequest, uploadErrorText } from "@/lib/server/uploadRules";
import { signAttachmentToken } from "@/lib/leave/attachmentToken";

export const runtime = "nodejs";

// AUTH-ONLY: any signed-in user attaches files to their own leave request.
//
// Round 59 — leave attachments are private (medical certificates):
//   - stored as Cloudinary type "authenticated" (no public delivery URL),
//     public id = a random UUID (no file name, no user), same folder;
//   - the response has NO Cloudinary URL and NO public id: only the name,
//     type, size and an opaque signed token (lib/leave/attachmentToken.js)
//     that a leave submit turns back into the stored file — for this user,
//     within 24 h. Files are read only through /api/leave/download.
export async function POST(req) {
  try {
    const gate = await requireSessionAPI();
    if (gate.res) return gate.res;

    // Over the limit by Content-Length: refuse before reading the body.
    const tooLarge = tooLargeRequest(req);
    if (tooLarge) return Response.json(tooLarge, { status: 413 });

    const form = await req.formData();
    const file = form.get("file");

    // Image or PDF, at most 4 MB (MIME type and extension must agree).
    const check = checkUpload(file);
    if (!check.ok) {
      return Response.json(
        { error: check.error, message: uploadErrorText(check.error), allowed: "JPG, PNG, GIF, WEBP, PDF", maxSize: "4MB" },
        { status: check.status }
      );
    }
    const isImage = check.kind === "image";
    const buffer = Buffer.from(await file.arrayBuffer());
    // Raw files keep their extension in the public id (Cloudinary has no
    // separate format for raw); it is the checked type, not the user's name.
    const publicId = `${crypto.randomUUID()}${isImage ? "" : ".pdf"}`;

    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        {
          folder: "hrms/leave-attachments",
          resource_type: isImage ? "image" : "raw",
          type: "authenticated",
          public_id: publicId,
          use_filename: false,
          unique_filename: false,
        },
        (error, res) => {
          if (error) reject(error);
          else resolve(res);
        }
      ).end(buffer);
    });

    const stored = {
      publicId: result.public_id,
      resourceType: isImage ? "image" : "raw",
      format: isImage ? String(result.format || "").toLowerCase() : "pdf",
      name: String(file.name || "ไฟล์แนบ").slice(0, 200),
      type: isImage ? "image" : "document",
      size: file.size,
    };
    return Response.json(
      { name: stored.name, type: stored.type, size: stored.size, token: signAttachmentToken(stored, gate.session.user.id) },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("Upload error:", err?.message);
    return Response.json({ error: "UPLOAD_FAILED", message: "อัปโหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
