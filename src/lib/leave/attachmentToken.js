/**
 * Upload tokens for private leave attachments (round 59).
 *
 * POST /api/upload/cloudinary stores a file as Cloudinary `authenticated`
 * and returns ONLY { name, type, size, token }. The token carries the stored
 * file's identity — { publicId, resourceType, format, name, type, size,
 * userId, exp } — so a leave can be submitted with it, while the browser
 * never learns the public id: once the server signs its own Cloudinary
 * requests, a public id is enough to read a file, and a browser that could
 * name any public id could attach (and then read) someone else's file.
 *
 * Format: v1.<iv>.<ciphertext>.<gcm tag>.<hmac>, base64url.
 *   - the payload JSON is encrypted with AES-256-GCM (opaque to the browser);
 *   - an HMAC-SHA256 over the same payload JSON is checked in constant time.
 * Both keys are derived (HKDF-SHA256) from NEXTAUTH_SECRET with fixed purpose
 * labels: no new environment variable. Valid for 24 h.
 *
 * Node-only (node:crypto). Not marked server-only so the pure checks can run
 * it under plain node; nothing on the client imports it.
 */
import crypto from "node:crypto";

export const ATTACHMENT_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const VERSION = "v1";
const LABEL_ENC = "hrms/leave-attachment-token/v1/enc";
const LABEL_MAC = "hrms/leave-attachment-token/v1/mac";
const FIELDS = ["publicId", "resourceType", "format", "name", "type", "size", "userId", "exp"];

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const fromB64u = (s) => Buffer.from(String(s), "base64url");

function keysOf(secret) {
  if (!secret) throw new Error("NEXTAUTH_SECRET is not set");
  const derive = (label) => Buffer.from(crypto.hkdfSync("sha256", Buffer.from(String(secret)), Buffer.alloc(0), Buffer.from(label), 32));
  return { enc: derive(LABEL_ENC), mac: derive(LABEL_MAC) };
}

/** The canonical payload JSON: exactly FIELDS, in this order. */
function canonical(p) {
  return JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, p[k] ?? null])));
}

/** A token for `file` ({ publicId, resourceType, format, name, type, size }) issued to `userId`. */
export function signAttachmentToken(file, userId, { now = Date.now(), secret = process.env.NEXTAUTH_SECRET } = {}) {
  const { enc, mac } = keysOf(secret);
  const plain = Buffer.from(canonical({ ...file, userId: String(userId), exp: now + ATTACHMENT_TOKEN_TTL_MS }), "utf8");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", enc, iv);
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  const sig = crypto.createHmac("sha256", mac).update(plain).digest();
  return [VERSION, b64u(iv), b64u(ct), b64u(tag), b64u(sig)].join(".");
}

/**
 * → { ok: true, file: { publicId, resourceType, format, name, type, size } }
 *   or { ok: false, reason: "invalid" | "expired" | "user" }.
 * `userId`: the submitting user — a token issued to anyone else is refused.
 */
export function verifyAttachmentToken(token, userId, { now = Date.now(), secret = process.env.NEXTAUTH_SECRET } = {}) {
  const parts = typeof token === "string" && token.length < 4096 ? token.split(".") : [];
  if (parts.length !== 5 || parts[0] !== VERSION) return { ok: false, reason: "invalid" };
  let plain;
  try {
    const { enc, mac } = keysOf(secret);
    const [, iv, ct, tag, sig] = parts.map((x, i) => (i ? fromB64u(x) : x));
    const decipher = crypto.createDecipheriv("aes-256-gcm", enc, iv);
    decipher.setAuthTag(tag);
    plain = Buffer.concat([decipher.update(ct), decipher.final()]);
    const expected = crypto.createHmac("sha256", mac).update(plain).digest();
    if (sig.length !== expected.length || !crypto.timingSafeEqual(sig, expected)) return { ok: false, reason: "invalid" };
  } catch {
    return { ok: false, reason: "invalid" };
  }
  let p;
  try {
    p = JSON.parse(plain.toString("utf8"));
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (!p || typeof p.publicId !== "string" || !p.publicId || !["image", "raw"].includes(p.resourceType)) return { ok: false, reason: "invalid" };
  if (!Number.isFinite(p.exp) || p.exp < now) return { ok: false, reason: "expired" };
  if (String(p.userId) !== String(userId)) return { ok: false, reason: "user" };
  return {
    ok: true,
    file: {
      publicId: p.publicId,
      resourceType: p.resourceType,
      format: String(p.format || ""),
      name: String(p.name || "ไฟล์แนบ").slice(0, 200),
      type: p.type === "image" ? "image" : "document",
      size: Number(p.size) > 0 ? Number(p.size) : 0,
    },
  };
}
