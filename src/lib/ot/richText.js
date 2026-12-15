import sanitizeHtml from "sanitize-html";

/**
 * "งานที่ทำ" as rich text (round 49) — the server side of the OT editor
 * (components/editor/RichTextEditor.jsx). An employee's OT text is read by HR,
 * so it is stored-XSS-relevant: it is sanitised on every create / update
 * (lib/ot/records.js) and again whenever it is served for rendering.
 *
 * The allow-list is EXACTLY the editor's toolbar subset (E1), nothing more:
 *   p, br, strong, em, u, s, span[style = color only], ul, ol, li,
 *   a[href (http / https only), target, rel]
 * Conventions ported from genesis-lab's lib/sanitizeRichHtml.js (the round
 * that sanitised its rich-HTML fields): an anchored colour grammar (so
 * `color: red; position: fixed` cannot smuggle a second declaration), an
 * explicit scheme list (never sanitize-html's default), the subtree-drop list
 * for tags whose content must not survive as text, `rel` forced on links,
 * and FAIL-CLOSED — a parse error returns "", never the input.
 *
 * `tasks` (plain text, used by the Excel export and every plain-text
 * reader) is DERIVED from the sanitised HTML here, never sent by the client.
 */

/** The raw HTML cap (characters), checked before sanitising. */
export const OT_HTML_MAX = 20000;

/** Tag AND content removed (genesis-lab SUBTREE_DROP_TAGS, plus iframe / frames). */
const SUBTREE_DROP_TAGS = [
  "script", "style", "object", "embed", "applet", "form", "input", "button", "select", "textarea",
  "link", "meta", "base", "noscript", "svg", "math", "iframe", "frame", "frameset", "template",
];

/** Colour: hex, rgb()/rgba(), or a bare named colour — whole-value match (genesis-lab COLOR_VALUE). */
const COLOR_VALUE = [
  /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i,
  /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/i,
  /^[a-z]+$/i,
];

export const OT_ALLOWED_TAGS = ["p", "br", "strong", "em", "u", "s", "span", "ul", "ol", "li", "a"];

const CONFIG = {
  allowedTags: OT_ALLOWED_TAGS,
  allowedAttributes: { a: ["href", "target", "rel"], span: ["style"] },
  allowedStyles: { span: { color: COLOR_VALUE } },
  allowedSchemes: ["http", "https"],
  allowedSchemesByTag: { a: ["http", "https"] },
  allowedSchemesAppliedToAttributes: ["href"],
  allowProtocolRelative: false,
  nonTextTags: SUBTREE_DROP_TAGS,
  transformTags: {
    // Every link opens in a new tab without a way back to this page.
    a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, target: "_blank", rel: "noopener noreferrer" } }),
  },
};

/** The sanitised HTML ("" for empty input or a parse failure). */
export function sanitizeOtHtml(html) {
  if (!html) return "";
  try {
    const out = sanitizeHtml(String(html), CONFIG);
    // An <a> left without an href (its URL was refused) is unwrapped to its text.
    return out.replace(/<a(?![^>]*\shref=)[^>]*>([\s\S]*?)<\/a>/g, "$1");
  } catch {
    return "";
  }
}

/* ── plain text from the sanitised HTML ─────────────────────── */

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (ENTITIES[e.toLowerCase()] !== undefined) return ENTITIES[e.toLowerCase()];
    if (/^#x/i.test(e)) return String.fromCodePoint(parseInt(e.slice(2), 16));
    if (/^#/.test(e)) return String.fromCodePoint(Number(e.slice(1)));
    return m;
  });

/**
 * A small tree of the sanitised HTML (it only ever holds OT_ALLOWED_TAGS,
 * well-formed — sanitize-html re-serialises it). Nodes: { tag, children } or text strings.
 */
function parse(html) {
  const root = { tag: "#root", children: [] };
  const stack = [root];
  const re = /<(\/?)([a-z0-9]+)[^>]*?(\/?)>|([^<]+)/gi;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) top.children.push(decode(m[4]));
    else if (m[1]) {
      const tag = m[2].toLowerCase();
      for (let i = stack.length - 1; i > 0; i -= 1) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
    } else {
      const node = { tag: m[2].toLowerCase(), children: [] };
      top.children.push(node);
      if (node.tag !== "br" && !m[3]) stack.push(node);
    }
  }
  return root;
}

const clean = (s) => s.replace(/\s+/g, " ").trim();
/** The text of an inline node or a paragraph. */
function textOf(node) {
  if (typeof node === "string") return node;
  return node.tag === "br" ? " " : node.children.map(textOf).join("");
}

/**
 * `tasks` from the sanitised HTML: one entry per paragraph, in document
 * order, whether it stands alone or inside a list item (an item holding
 * several paragraphs gives several entries — round 50); nested list items are
 * prefixed "– " per nesting level ("– sub item"). Empty entries are dropped.
 */
export function tasksFromHtml(html) {
  const out = [];
  const walkList = (list, depth) => {
    for (const li of list.children) {
      if (typeof li === "string" || li.tag !== "li") continue;
      const add = (s) => {
        const text = clean(s);
        if (text) out.push(`${"– ".repeat(depth)}${text}`);
      };
      let run = ""; // bare inline content, up to the next paragraph or list
      for (const c of li.children) {
        const isList = c.tag === "ul" || c.tag === "ol";
        if (!isList && c.tag !== "p") {
          run += textOf(c);
          continue;
        }
        add(run);
        run = "";
        if (isList) walkList(c, depth + 1);
        else add(textOf(c));
      }
      add(run);
    }
  };
  const walk = (node) => {
    for (const c of node.children) {
      if (typeof c === "string") {
        if (clean(c)) out.push(clean(c));
      } else if (c.tag === "ul" || c.tag === "ol") walkList(c, 0);
      else if (c.tag === "p") {
        const text = clean(textOf(c));
        if (text) out.push(text);
      } else walk(c);
    }
  };
  walk(parse(html || ""));
  return out;
}
