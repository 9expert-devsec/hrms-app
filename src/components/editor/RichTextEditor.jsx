"use client";

/**
 * A small rich-text editor (round 49) — ported from genesis-lab's article
 * editor (src/app/admin/articles/_components/ArticleForm.jsx: EditorToolbar,
 * ToolbarButton, ColorPicker; extension set from
 * src/components/admin/articleEditorExtensions.js), trimmed to the subset a
 * short work log needs (E1) and restyled to the HRMS tokens. No images,
 * tables, video, headings, fonts or HTML source mode.
 *
 *   value       HTML ("" = empty)            onChange(html)  "" when empty
 *   minHeight   (px)                         maxLength       (plain-text chars)
 *
 * It starts as one empty paragraph with no hint text, and goes back to that
 * when the user deletes everything (round 50); a list is only ever the user's
 * choice. Enter means "one more item" either way: a paragraph is one task.
 * Pasted Word / Google Docs / web content keeps only what this schema has
 * (marks, colour, lists, links) — everything else is dropped by the editor,
 * and the server sanitises again (lib/ot/richText.js).
 */
import { useEffect, useRef, useState } from "react";
import { EditorContent, Extension, useEditor } from "@tiptap/react";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextStyle from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import TiptapLink from "@tiptap/extension-link";
import {
  Baseline,
  Bold,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";

const LINE = "#E3EAF5";
const NAVY = "#0D1B2A";
const BLUE = "#005CFF";
const MUTED = "#8592A6";
const RED = "#B91C1C";

/** One empty paragraph: the editor's empty state. */
export const EMPTY_HTML = "<p></p>";
/** genesis-lab's ColorPicker palette. */
export const TEXT_COLORS = ["#0D1B2A", "#005CFF", "#22C55E", "#F59E0B", "#EF4444", "#8B5CF6", "#94A3B8"];
const HTTP_URL = /^https?:\/\/[^\s]+$/i;

/**
 * The toolbar (E1), in order. One array so items are easy to add later:
 * { key, title, icon, run(editor), active?(editor), disabled?(editor) },
 * "|" for a divider, { key: "color" } for the colour control.
 */
export const TOOLBAR = [
  { key: "bold", title: "ตัวหนา", icon: Bold, run: (e) => e.chain().focus().toggleBold().run(), active: (e) => e.isActive("bold") },
  { key: "italic", title: "ตัวเอียง", icon: Italic, run: (e) => e.chain().focus().toggleItalic().run(), active: (e) => e.isActive("italic") },
  { key: "underline", title: "ขีดเส้นใต้", icon: UnderlineIcon, run: (e) => e.chain().focus().toggleUnderline().run(), active: (e) => e.isActive("underline") },
  { key: "strike", title: "ขีดฆ่า", icon: Strikethrough, run: (e) => e.chain().focus().toggleStrike().run(), active: (e) => e.isActive("strike") },
  { key: "color" },
  "|",
  { key: "bullet", title: "รายการแบบจุด", icon: List, run: (e) => e.chain().focus().toggleBulletList().run(), active: (e) => e.isActive("bulletList") },
  { key: "ordered", title: "รายการแบบตัวเลข", icon: ListOrdered, run: (e) => e.chain().focus().toggleOrderedList().run(), active: (e) => e.isActive("orderedList") },
  { key: "outdent", title: "ลดระดับย่อหน้า", icon: IndentDecrease, run: (e) => e.chain().focus().liftListItem("listItem").run(), disabled: (e) => !e.can().liftListItem("listItem") },
  { key: "indent", title: "เพิ่มระดับย่อหน้า", icon: IndentIncrease, run: (e) => e.chain().focus().sinkListItem("listItem").run(), disabled: (e) => !e.can().sinkListItem("listItem") },
  "|",
  { key: "link", title: "ลิงก์", icon: LinkIcon, run: null, active: (e) => e.isActive("link") },
  { key: "clear", title: "ล้างรูปแบบ", icon: RemoveFormatting, run: (e) => e.chain().focus().unsetAllMarks().run() },
  "|",
  { key: "undo", title: "ย้อนกลับ", icon: Undo2, run: (e) => e.chain().focus().undo().run(), disabled: (e) => !e.can().undo() },
  { key: "redo", title: "ทำซ้ำ", icon: Redo2, run: (e) => e.chain().focus().redo().run(), disabled: (e) => !e.can().redo() },
];

/**
 * Deleting the last of the text leaves one plain paragraph, not an empty list
 * item. Only a text → no text change counts, so a list button pressed in an
 * empty editor keeps its empty item. Undo / redo and IME composition are left alone.
 */
const ResetWhenEmptied = Extension.create({
  name: "resetWhenEmptied",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction: (trs, oldState, newState) => {
          if (!trs.some((tr) => tr.docChanged) || trs.some((tr) => tr.getMeta("history$") || tr.getMeta("composition"))) return null;
          if (!oldState.doc.textContent || newState.doc.textContent) return null;
          const { doc, schema } = newState;
          if (doc.childCount === 1 && doc.firstChild.type === schema.nodes.paragraph) return null;
          const tr = newState.tr.replaceWith(0, doc.content.size, schema.nodes.paragraph.create());
          return tr.setSelection(TextSelection.create(tr.doc, 1));
        },
      }),
    ];
  },
});

/** The schema (E1): StarterKit without headings / quotes / code / rules, + underline, colour, links. */
function extensions() {
  return [
    StarterKit.configure({ heading: false, blockquote: false, codeBlock: false, code: false, horizontalRule: false }),
    Underline,
    TextStyle,
    Color,
    // openOnClick: false — a click places the cursor (genesis-lab's setting); http/https only.
    TiptapLink.configure({
      openOnClick: false,
      autolink: true,
      protocols: ["http", "https"],
      HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" },
      validate: (href) => HTTP_URL.test(href),
    }),
    ResetWhenEmptied,
  ];
}

const isEmpty = (editor) => !editor.getText().trim();

function ToolbarButton({ title, active, disabled, onClick, children, testid }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={active || undefined}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-30"
      style={active ? { background: BLUE, color: "#fff" } : { color: NAVY }}
      data-testid={testid}
    >
      {children}
    </button>
  );
}

function ColorControl({ editor }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const current = editor.getAttributes("textStyle")?.color || null;
  useEffect(() => {
    if (!open) return;
    const close = (e) => wrap.current && !wrap.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={wrap} className="relative shrink-0">
      <ToolbarButton title="สีตัวอักษร" active={open} onClick={() => setOpen((o) => !o)} testid="rte-color">
        <span className="flex flex-col items-center leading-none">
          <Baseline size={16} />
          <span className="mt-[1px] h-[3px] w-4 rounded-sm" style={{ background: current || NAVY }} />
        </span>
      </ToolbarButton>
      {open && (
        <div role="menu" aria-label="สีตัวอักษร" className="fixed z-50 mt-1 flex gap-1 rounded-lg border bg-white p-1.5 shadow-lg" style={{ borderColor: LINE }}>
          {TEXT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().setColor(c).run();
                setOpen(false);
              }}
              title={c}
              aria-label={`สี ${c}`}
              className="h-6 w-6 rounded-md border"
              style={{ background: c, borderColor: LINE }}
              data-testid={`rte-color-${c.slice(1)}`}
            />
          ))}
          <button
            type="button"
            role="menuitem"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              editor.chain().focus().unsetColor().run();
              setOpen(false);
            }}
            title="ล้างสี"
            aria-label="ล้างสี"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border text-[12px]"
            style={{ borderColor: LINE, color: MUTED }}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export default function RichTextEditor({ id, value, onChange, minHeight = 140, maxLength = null, testid = "rte" }) {
  const lastEmitted = useRef(value || "");
  const [linkError, setLinkError] = useState("");
  const [, setTick] = useState(0); // re-render the toolbar's active states on selection changes
  const editor = useEditor({
    immediatelyRender: false, // Next.js: no SSR of the editor
    extensions: extensions(),
    content: value || EMPTY_HTML,
    editorProps: {
      attributes: {
        class: "hr-rte-content",
        "aria-label": "งานที่ทำ",
        role: "textbox",
        "aria-multiline": "true",
        ...(id ? { id } : {}),
        "data-testid": `${testid}-content`,
      },
    },
    onUpdate: ({ editor: e }) => {
      const html = isEmpty(e) ? "" : e.getHTML();
      lastEmitted.current = html;
      onChange?.(html);
    },
    onSelectionUpdate: () => setTick((t) => t + 1),
    onTransaction: () => setTick((t) => t + 1),
  });

  // A new value from outside (an entry loaded for editing, ล้าง): replace the content.
  useEffect(() => {
    if (!editor || (value || "") === lastEmitted.current) return;
    lastEmitted.current = value || "";
    editor.commands.setContent(value || EMPTY_HTML, false);
  }, [editor, value]);

  const setLink = () => {
    if (!editor) return;
    const prev = editor.getAttributes("link")?.href ?? "";
    // A prompt, as genesis-lab's toolbar does (handleSetLink).
    const url = window.prompt("ลิงก์ (http:// หรือ https://)", prev || "https://");
    if (url === null) return;
    const v = url.trim();
    if (!v || v === "https://") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkError("");
      return;
    }
    if (!HTTP_URL.test(v)) {
      setLinkError("ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://");
      return;
    }
    setLinkError("");
    if (editor.state.selection.empty && !editor.isActive("link")) editor.chain().focus().insertContent({ type: "text", text: v, marks: [{ type: "link", attrs: { href: v } }] }).run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: v }).run();
  };

  const length = editor ? editor.getText().length : 0;
  const over = maxLength != null && length > maxLength;

  return (
    <div className="min-w-0 max-w-full" data-testid={testid}>
      <style>{RTE_CSS}</style>
      <div className="overflow-hidden rounded-[10px] border bg-white focus-within:ring-2 focus-within:ring-[#005CFF]/30" style={{ borderColor: over ? "#F87171" : LINE }}>
        {/* The toolbar scrolls sideways on a narrow screen; it never widens the editor
            (contain: inline-size — its buttons do not count toward the editor's minimum width). */}
        <div role="toolbar" aria-label="จัดรูปแบบ" className="flex max-w-full items-center gap-0.5 overflow-x-auto border-b px-1.5 py-1" style={{ borderColor: LINE, scrollbarWidth: "thin", contain: "inline-size" }} data-testid={`${testid}-toolbar`}>
          {TOOLBAR.map((item, i) => {
            if (item === "|") return <span key={`d${i}`} className="mx-1 h-5 w-px shrink-0" style={{ background: LINE }} aria-hidden="true" />;
            if (!editor) return <span key={item.key} className="h-8 w-8 shrink-0" />;
            if (item.key === "color") return <ColorControl key="color" editor={editor} />;
            const Icon = item.icon;
            return (
              <ToolbarButton
                key={item.key}
                title={item.title}
                active={item.active?.(editor)}
                disabled={item.disabled?.(editor)}
                onClick={() => (item.key === "link" ? setLink() : item.run(editor))}
                testid={`rte-${item.key}`}
              >
                <Icon size={16} />
              </ToolbarButton>
            );
          })}
        </div>
        <div className="px-3 py-2" style={{ minHeight }} onClick={() => editor?.commands.focus()}>
          <EditorContent editor={editor} />
        </div>
      </div>
      {(linkError || maxLength != null) && (
        <div className="mt-1 flex justify-between gap-2 text-[12px]">
          <span style={{ color: RED }} role={linkError ? "alert" : undefined}>{linkError}</span>
          {maxLength != null && (
            <span style={{ color: over ? RED : MUTED }} data-testid={`${testid}-count`}>
              {length.toLocaleString("en-US")}/{maxLength.toLocaleString("en-US")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** The editor surface's own styles (scoped by class). */
const RTE_CSS = `
.hr-rte-content { outline: none; font-size: 14px; line-height: 1.6; color: ${NAVY}; }
.hr-rte-content p { margin: 0; }
.hr-rte-content ul, .hr-rte-content ol { margin: 0; padding-left: 1.4em; }
.hr-rte-content ul { list-style: disc; }
.hr-rte-content ul ul { list-style: circle; }
.hr-rte-content ul ul ul { list-style: square; }
.hr-rte-content ol { list-style: decimal; }
.hr-rte-content ol ol { list-style: lower-alpha; }
.hr-rte-content a { color: ${BLUE}; text-decoration: underline; }
`;
