/**
 * Shows "งานที่ทำ" (round 49): the stored rich text (`html` — already
 * sanitised on the server when it was saved AND again when it was served,
 * lib/ot/records.js entryOut), or, for records before round 49, the plain
 * `tasks` as the same bullet list as before. Scoped styles: list indent,
 * bullets, link colour. Server-renderable.
 */
const NAVY = "#0D1B2A";
const BLUE = "#005CFF";

export default function RichTextView({ html, tasks, testid = "rich-text-view" }) {
  if (html) {
    return (
      <>
        <style>{VIEW_CSS}</style>
        {/* Sanitised server-side with the E1 allow-list (lib/ot/richText.js), on save and again when served. */}
        <div className="hr-rtv" data-testid={testid} dangerouslySetInnerHTML={{ __html: html }} />
      </>
    );
  }
  return (
    <ul className="space-y-1 text-[14px] leading-6" style={{ color: NAVY }} data-testid={testid}>
      {(tasks || []).map((t, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden="true">•</span>
          <span className="min-w-0 break-words">{t}</span>
        </li>
      ))}
    </ul>
  );
}

const VIEW_CSS = `
.hr-rtv { font-size: 14px; line-height: 1.6; color: ${NAVY}; overflow-wrap: anywhere; }
.hr-rtv p { margin: 0; }
.hr-rtv ul, .hr-rtv ol { margin: 0; padding-left: 1.3em; }
.hr-rtv ul { list-style: disc; }
.hr-rtv ul ul { list-style: circle; }
.hr-rtv ul ul ul { list-style: square; }
.hr-rtv ol { list-style: decimal; }
.hr-rtv ol ol { list-style: lower-alpha; }
.hr-rtv a { color: ${BLUE}; text-decoration: underline; }
`;
