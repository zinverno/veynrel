export interface Rect { left: number; top: number; width: number; height: number }
export interface Layout {
  mode: "circle" | "fan" | "list";
  buttons: Rect[];
  panel: Rect;
}

const gap = 8;
const right = (r: Rect) => r.left + r.width;
const bottom = (r: Rect) => r.top + r.height;
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));

function fits(area: Rect, r: Rect, others: Rect[]): boolean {
  return r.left >= area.left && r.top >= area.top &&
    right(r) <= right(area) && bottom(r) <= bottom(area) &&
    others.every(b => right(r) + gap <= b.left || right(b) + gap <= r.left ||
      bottom(r) + gap <= b.top || bottom(b) + gap <= r.top);
}

/** Keep the list and its own scroll area on one side of the fixed grip and toggle. */
function listPanel(area: Rect, dock: Rect): Rect {
  const regions = [
    { ...area, height: dock.top - area.top - gap },
    { ...area, top: bottom(dock) + gap, height: bottom(area) - bottom(dock) - gap },
    { ...area, width: dock.left - area.left - gap },
    { ...area, left: right(dock) + gap, width: right(area) - right(dock) - gap },
  ];
  const score = (r: Rect) => clamp(r.width, 0, 256) * clamp(r.height, 0, 432) * (r.width < 136 ? .25 : 1);
  const region = regions.reduce((a, b) => score(a) >= score(b) ? a : b);
  const width = clamp(region.width, 0, 256), height = clamp(region.height, 0, 432);
  return { width, height, left: clamp(dock.left, region.left, right(region) - width),
    top: clamp(dock.top, region.top, bottom(region) - height) };
}

/** All rectangles use the same CSS viewport coordinates, including in popouts. */
export function floatingLayout(area: Rect, dock: Rect, toggle: Rect, count: number, size: number): Layout {
  const x = toggle.left + toggle.width / 2, y = toggle.top + toggle.height / 2;
  const list: Layout = { mode: "list", buttons: [], panel: listPanel(area, dock) };
  if (!count || size <= 0 || count * size * size > area.width * area.height) return list;

  const half = Math.PI / 2;
  // Try a full turn, then inward half and quarter turns in a stable order.
  for (const span of [4, 2, 1]) {
    for (let side = 0; side < (span === 4 ? 1 : 4); side++) {
      const start = span === 4 ? -half : side * half;
      const delta = span * half / (span === 4 ? count : Math.max(1, count - 1));
      // Alternate the six corner targets on two arcs without changing their angles.
      // Keep the first outer target a full button pitch beyond the inner one on the first axis.
      const inner = span === 1 && count === 6 ? 2 * (size + gap) + gap : 0;
      const minRadius = inner ? Math.ceil((inner + size + gap) / Math.cos(delta))
        : count === 1 ? size + gap : Math.ceil((size + gap) / (2 * Math.sin(delta / 2)));
      const limit = Math.max(120, Math.ceil(minRadius * Math.SQRT2) + gap);
      for (let radius = Math.max(span === 4 ? 92 : 88, minRadius); radius <= limit; radius += 4) {
        const boxes = [dock];
        for (let i = 0; i < count; i++) {
          const angle = start + i * delta;
          const distance = inner && i % 2 === 0 ? inner : radius;
          const box = { width: size, height: size, left: Math.round(x + distance * Math.cos(angle) - size / 2),
            top: Math.round(y + distance * Math.sin(angle) - size / 2) };
          if (!fits(area, box, boxes)) break;
          boxes.push(box);
        }
        if (boxes.length !== count + 1) continue;
        const width = Math.min(256, area.width), height = 84;
        const left = clamp(x - width / 2, area.left, right(area) - width);
        const top = clamp(y - height / 2, area.top, bottom(area) - height);
        const panel = [
          { left, top: Math.max(...boxes.map(bottom)) + gap, width, height },
          { left, top: Math.min(...boxes.map(b => b.top)) - height - gap, width, height },
          { top, left: Math.max(...boxes.map(right)) + gap, width, height },
          { top, left: Math.min(...boxes.map(b => b.left)) - width - gap, width, height },
        ].find(r => fits(area, r, boxes));
        if (panel) return { mode: span === 4 ? "circle" : "fan", buttons: boxes.slice(1), panel };
      }
    }
  }
  return list;
}

/** Only move the caption. Project it onto free space beside the focused or hovered action. */
export function actionCaption(area: Rect, dock: Rect, layout: Layout, index: number, height: number): Rect {
  const target = layout.buttons[index];
  if (!target || height <= 0) return layout.panel;
  const { width } = layout.panel;
  const x = target.left + target.width / 2, y = target.top + target.height / 2;
  const boxes = [dock, ...layout.buttons];
  const lefts = [clamp(x - width / 2, area.left, right(area) - width)];
  const tops = [clamp(y - height / 2, area.top, bottom(area) - height)];
  for (const box of boxes) {
    lefts.push(box.left - gap - width, right(box) + gap);
    tops.push(box.top - gap - height, bottom(box) + gap);
  }
  let best = layout.panel, distance = Infinity;
  for (const left of lefts) for (const top of tops) {
    const rect = { left, top, width, height };
    if (!fits(area, rect, boxes)) continue;
    const d = Math.hypot(x - clamp(x, left, right(rect)), y - clamp(y, top, bottom(rect)));
    if (d < distance) { distance = d; best = rect; }
  }
  return best;
}
