/**
 * Fixed-grid layout of the org chart. Pure: positions come from the data and
 * the sizes below alone, so nothing is measured and cards can never overlap.
 * OrgNodes.jsx draws each part at exactly these heights — change them together.
 */

const CARD_W = 244;
const EXEC_W = 250;
const EXEC_H = 82;
const EXEC_GAP = 24;

// Card: border, header, padding, then rows with a small gap between them.
const BORDER = 1;
const HEADER_H = 38;
const PAD = 10;
const ROW_GAP = 2;
const HEAD_ROW_H = 68;
const NO_HEAD_H = 50;
const MEMBER_H = 40;
const PILL_H = 29;

const EXEC_TO_ROW = 64; // executives' bottom → first row of cards
const ROW_GAP_Y = 72; // tallest card of a row → next row
const BUS_ABOVE = 26; // bus line → card top

/** Column x positions; the trunk runs down the 40 px centre gap. */
const GRIDS = {
  4: { columns: [0, 264, 548, 812], trunk: 528 },
  2: { columns: [0, 284], trunk: 264 },
};

const columnsOf = (count, perRow) => (perRow === 4 && count === 2 ? [1, 2] : perRow === 4 && count === 1 ? [1] : [...Array(count).keys()]);

function cardHeight(dept, collapsed) {
  const first = dept.head ? HEAD_ROW_H : NO_HEAD_H;
  const n = dept.members.length;
  const rest = n === 0 ? 0 : collapsed ? ROW_GAP + PILL_H : n * (ROW_GAP + MEMBER_H);
  return 2 * BORDER + HEADER_H + 2 * PAD + first + rest;
}

/**
 * → { nodes, spots, lines, trunk, halfWidth }
 * `spots` lists every place a person appears, in reading order, with the point
 * to centre on; `lines` are the connector segments [x1, y1, x2, y2].
 */
export function layoutOrgChart({ executives, departments }, { collapsed, perRow = 4 }) {
  const { columns, trunk } = GRIDS[perRow];
  const nodes = [];
  const spots = [];
  const lines = [];

  const execWidth = executives.length * EXEC_W + (executives.length - 1) * EXEC_GAP;
  executives.forEach(({ role, person }, i) => {
    const x = trunk - execWidth / 2 + i * (EXEC_W + EXEC_GAP);
    const id = `exec-${role}`;
    nodes.push({ id, type: "executive", x, y: 0, width: EXEC_W, height: EXEC_H, data: { role, person } });
    spots.push({ key: `${id}:${person.id}`, person, x: x + EXEC_W / 2, y: EXEC_H / 2 });
  });
  if (executives.length === 2) lines.push([trunk - EXEC_GAP / 2, EXEC_H / 2, trunk + EXEC_GAP / 2, EXEC_H / 2]);

  let top = executives.length ? EXEC_H + EXEC_TO_ROW : BUS_ABOVE;
  let trunkEnd = null;
  let trunkStart = executives.length === 2 ? EXEC_H / 2 : EXEC_H;
  for (let i = 0; i < departments.length; i += perRow) {
    const row = departments.slice(i, i + perRow);
    const slots = columnsOf(row.length, perRow);
    const centres = slots.map((c) => columns[c] + CARD_W / 2);
    const busY = top - BUS_ABOVE;
    let tallest = 0;

    row.forEach((dept, j) => {
      const x = columns[slots[j]];
      const isCollapsed = collapsed.has(dept.id);
      const height = cardHeight(dept, isCollapsed);
      tallest = Math.max(tallest, height);
      nodes.push({ id: dept.id, type: "department", x, y: top, width: CARD_W, height, data: { dept, collapsed: isCollapsed } });
      lines.push([centres[j], busY, centres[j], top]);

      const bodyTop = top + BORDER + HEADER_H + PAD;
      const firstRow = dept.head ? HEAD_ROW_H : NO_HEAD_H;
      if (dept.head) {
        spots.push({ key: `${dept.id}:${dept.head.id}`, person: dept.head, x: centres[j], y: bodyTop + HEAD_ROW_H / 2 });
      }
      dept.members.forEach((person, k) => {
        const y = bodyTop + firstRow + k * (ROW_GAP + MEMBER_H) + ROW_GAP + MEMBER_H / 2;
        spots.push({ key: `${dept.id}:${person.id}`, person, x: centres[j], y, deptId: dept.id });
      });
    });

    lines.push([Math.min(trunk, ...centres), busY, Math.max(trunk, ...centres), busY]);
    if (!executives.length && trunkEnd === null) trunkStart = busY;
    trunkEnd = busY;
    top += tallest + ROW_GAP_Y;
  }
  if (trunkEnd !== null) lines.push([trunk, trunkStart, trunk, trunkEnd]);

  const halfWidth = Math.max(0, ...nodes.map((n) => Math.max(trunk - n.x, n.x + n.width - trunk)));
  return { nodes, spots, lines, trunk, halfWidth };
}
