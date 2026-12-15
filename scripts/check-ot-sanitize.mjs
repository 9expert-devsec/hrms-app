// Round 49 — the OT "งานที่ทำ" sanitiser (src/lib/ot/richText.js) against the
// stored-XSS cases and the formatting the editor must keep.
//   node scripts/check-ot-sanitize.mjs
import assert from "node:assert/strict";
import { OT_HTML_MAX, sanitizeOtHtml, tasksFromHtml } from "../src/lib/ot/richText.js";

let n = 0;
function check(label, fn) {
  fn();
  n += 1;
  console.log(`ok ${n} - ${label}`);
}
const s = sanitizeOtHtml;

/* ── stripped or neutralised ── */
check("<script> is removed with its content", () => {
  const out = s("<p>ok<script>alert(1)</script></p><script src=x></script>");
  assert.equal(out, "<p>ok</p>");
});
check("<img onerror> is removed", () => {
  const out = s('<p>a<img src=x onerror="alert(1)">b</p>');
  assert.equal(out, "<p>ab</p>");
  assert.ok(!/onerror|<img/i.test(out));
});
check('<a href="javascript:…"> loses the link, keeps the text', () => {
  const out = s('<p><a href="javascript:alert(1)">click</a> <a href="JaVaScRiPt:alert(1)">x</a> <a href="data:text/html,<script>alert(1)</script>">d</a></p>');
  assert.ok(!/javascript|data:|<a/i.test(out), out);
  assert.equal(out, "<p>click x d</p>");
});
check('style="position:fixed…" is dropped (also smuggled after a colour)', () => {
  const out = s('<p><span style="position:fixed;top:0;left:0;width:100%">a</span><span style="color:red;position:fixed">b</span><strong style="position:fixed">c</strong></p>');
  assert.ok(!/position|fixed/i.test(out), out);
  // The allowed colour declaration stays; the smuggled one goes.
  assert.equal(out, '<p><span>a</span><span style="color:red">b</span><strong>c</strong></p>');
});
check("<iframe> is removed with its content", () => {
  const out = s('<p>x</p><iframe src="https://evil.example"></iframe><iframe srcdoc="<script>alert(1)</script>"></iframe>');
  assert.equal(out, "<p>x</p>");
});
check("on* attributes are removed", () => {
  const out = s('<p onclick="alert(1)" onmouseover="x()"><strong onload="y()">b</strong><a href="https://ok.example" onfocus="z()">l</a></p>');
  assert.ok(!/\son[a-z]+=/i.test(out), out);
});
check("other tags (headings, tables, images, divs) are unwrapped or dropped", () => {
  const out = s('<h1>T</h1><table><tr><td>c</td></tr></table><div style="background:red">d</div>');
  assert.ok(!/<h1|<table|<td|<div|background/i.test(out), out);
});
check("fail closed: nothing at all for empty input", () => {
  assert.equal(s(""), "");
  assert.equal(s(null), "");
});

/* ── survives ── */
check("bold (and italic / underline / strike) survive", () => {
  const html = "<p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s></p>";
  assert.equal(s(html), html);
});
check("text colour survives (hex and rgb)", () => {
  const html = '<p><span style="color:#EF4444">red</span><span style="color:rgb(0, 92, 255)">blue</span></p>';
  assert.equal(s(html), html);
});
check("a nested list survives, and its tasks flatten as “– sub item”", () => {
  const html = "<ul><li><p>งาน A</p><ul><li><p>ย่อย 1</p></li><li><p>ย่อย 2</p></li></ul></li><li><p>งาน B</p></li></ul><ol><li><p>ข้อ 1</p></li></ol>";
  assert.equal(s(html), html);
  assert.deepEqual(tasksFromHtml(s(html)), ["งาน A", "– ย่อย 1", "– ย่อย 2", "งาน B", "ข้อ 1"]);
});
check("an https link survives, forced to target=_blank rel=noopener noreferrer", () => {
  const out = s('<p><a href="https://example.com/a?b=1" rel="nofollow" target="_self">ลิงก์</a></p>');
  assert.match(out, /^<p><a [^>]*>ลิงก์<\/a><\/p>$/);
  assert.match(out, /\shref="https:\/\/example\.com\/a\?b=1"/);
  assert.match(out, /\starget="_blank"/);
  assert.match(out, /\srel="noopener noreferrer"/);
});
check("tasks: entities decoded, marks and <br> flattened, empty items dropped", () => {
  assert.deepEqual(tasksFromHtml(s("<ul><li><p><strong>A</strong> &amp; B<br>C</p></li><li><p></p></li></ul><p>D</p>")), ["A & B C", "D"]);
});
check("tasks: plain paragraphs are one entry each, blank ones dropped", () => {
  assert.deepEqual(tasksFromHtml(s("<p>งาน 1</p><p></p><p><strong>งาน</strong> 2</p><p>   </p><p>งาน 3</p>")), ["งาน 1", "งาน 2", "งาน 3"]);
  assert.deepEqual(tasksFromHtml(s("<p></p><p> </p><p>&nbsp;</p><ul><li><p></p></li></ul>")), []);
});
check("tasks: mixed paragraphs, bullets and nested bullets come out in document order", () => {
  const html = "<p>ก่อน</p><ul><li><p>A</p><ul><li><p>A1</p></li></ul><p>A ต่อ</p></li><li><p>B</p><p>B ต่อ</p></li></ul><p>หลัง</p>";
  assert.deepEqual(tasksFromHtml(s(html)), ["ก่อน", "A", "– A1", "A ต่อ", "B", "B ต่อ", "หลัง"]);
});
check(`the raw HTML cap is ${OT_HTML_MAX} characters`, () => {
  assert.equal(OT_HTML_MAX, 20000);
});

console.log(`\nall ${n} checks passed`);
