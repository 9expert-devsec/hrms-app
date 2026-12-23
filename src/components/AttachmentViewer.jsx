"use client";

import { useState } from "react";
import { Paperclip, FileText, X, Download, ExternalLink } from "lucide-react";
import { attachmentDownloadHref, leaveAttachmentList } from "@/lib/leave/attachments";

const NAVY = "#0D1B2A";
const BLUE = "#005CFF";
const SLATE = "#5E6A7E";
const ICE = "#F8FAFD";

function fmtSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Round 59: the API sends each file as { position, name, type, size, format,
// viewable } — never a URL. Images and PDFs open through the
// permission-checked route with &view=1; everything else downloads.
const getAttachments = leaveAttachmentList;

export function hasAttachments(leave) {
  return getAttachments(leave).length > 0;
}

function DocChip({ att, href, viewHref }) {
  return (
    <div className="flex items-center gap-2" style={{ background: ICE, border: "1px solid rgba(0,92,255,0.10)", borderRadius: 8, padding: "8px 12px" }} data-testid="attachment-file">
      <FileText size={16} style={{ color: BLUE, flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <div style={{ color: NAVY, fontSize: 13, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 180 }}>{att.name || "document"}</div>
        <div className="flex items-center gap-3" style={{ fontSize: 12 }}>
          {att.size > 0 && <span style={{ color: SLATE }}>{fmtSize(att.size)}</span>}
          {viewHref && (
            <a href={viewHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold" style={{ color: BLUE }} data-testid="attachment-view">
              <ExternalLink size={12} aria-hidden /> เปิดดู
            </a>
          )}
          <a href={href} download={att.name || "document"} className="inline-flex items-center gap-1 font-semibold" style={{ color: BLUE }} data-testid="attachment-download">
            <Download size={12} aria-hidden /> ดาวน์โหลด
          </a>
        </div>
      </div>
    </div>
  );
}

export default function AttachmentViewer({ leave }) {
  const [lightbox, setLightbox] = useState(null);
  const [broken, setBroken] = useState(() => new Set()); // positions whose image failed to load
  const attachments = getAttachments(leave);

  if (attachments.length === 0) return null;
  const hrefOf = (att, view = false) => attachmentDownloadHref(leave._id, att.position, { view });

  return (
    <>
      <div style={{ marginTop: 8 }}>
        <div className="flex items-center gap-1.5 mb-2">
          <Paperclip size={14} style={{ color: SLATE }} />
          <span style={{ color: NAVY, fontSize: 13, fontWeight: 600 }}>
            เอกสารแนบ ({attachments.length})
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {attachments.map((att) => {
            const isImg = att.type === "image" && att.viewable !== false && !broken.has(att.position);
            if (isImg) {
              return (
                <button
                  key={att.position}
                  type="button"
                  onClick={() => setLightbox(att)}
                  aria-label={`ดูรูป ${att.name || "ไฟล์แนบ"}`}
                  style={{ width: 80, height: 80, borderRadius: 8, overflow: "hidden", cursor: "pointer", border: "1px solid rgba(0,92,255,0.10)", position: "relative", padding: 0 }}
                  data-testid="attachment-thumb"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={hrefOf(att, true)}
                    alt={att.name || "attachment"}
                    onError={() => setBroken((s) => new Set(s).add(att.position))}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </button>
              );
            }
            return <DocChip key={att.position} att={att} href={hrefOf(att)} viewHref={att.viewable && att.type !== "image" ? hrefOf(att, true) : null} />;
          })}
        </div>
      </div>

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.85)" }}
          onClick={() => setLightbox(null)}
          data-testid="attachment-lightbox"
        >
          <button
            onClick={() => setLightbox(null)}
            aria-label="ปิด"
            className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full"
            style={{ background: "rgba(255,255,255,0.15)", color: "#FFFFFF" }}
          >
            <X size={20} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={hrefOf(lightbox, true)}
            alt={lightbox.name || "attachment"}
            onClick={(e) => e.stopPropagation()}
            onError={() => {
              setBroken((s) => new Set(s).add(lightbox.position));
              setLightbox(null);
            }}
            style={{ maxWidth: "90vw", maxHeight: "85vh", objectFit: "contain", borderRadius: 8 }}
          />
          <div className="mt-2 flex items-center gap-4" onClick={(e) => e.stopPropagation()}>
            {lightbox.name && <p style={{ color: "rgba(255,255,255,0.7)", fontSize: 13 }}>{lightbox.name}</p>}
            <a href={hrefOf(lightbox)} download={lightbox.name || "image"} className="inline-flex items-center gap-1 text-[13px] font-semibold" style={{ color: "#FFFFFF" }} data-testid="attachment-lightbox-download">
              <Download size={14} aria-hidden /> ดาวน์โหลด
            </a>
          </div>
        </div>
      )}
    </>
  );
}
