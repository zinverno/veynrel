import { describe, expect, it } from "vitest";
import { actionCaption, floatingLayout, type Rect } from "./layout";

function sample(w: number, h: number, x: number, y: number, count: number) {
  const area = { left: 87, top: 53, width: w, height: h };
  const dock = { left: area.left + x * (w - 100), top: area.top + y * (h - 54), width: 100, height: 54 };
  const toggle = { left: dock.left + 51, top: dock.top + 5, width: 44, height: 44 };
  const compute = () => floatingLayout(area, dock, toggle, count, 44);
  const layout = compute();
  expect(layout).toEqual(compute());
  expect(layout.buttons).toHaveLength(layout.mode === "list" ? 0 : count);
  const used: Rect[] = [dock];
  for (const r of [...layout.buttons, layout.panel]) {
    expect(Object.values(r).every(Number.isFinite)).toBe(true);
    expect(r.width > 0 && r.height > 0 && r.left >= area.left && r.top >= area.top &&
      r.left + r.width <= area.left + w && r.top + r.height <= area.top + h).toBe(true);
    for (const b of used) {
      expect(r.left >= b.left + b.width + 8 || r.top >= b.top + b.height + 8 ||
        b.left >= r.left + r.width + 8 || b.top >= r.top + r.height + 8).toBe(true);
    }
    used.push(r);
  }
  return layout;
}

describe("floating action geometry", () => {
  it("uses a full circle, inward fans on every edge and a scrollable fallback", () => {
    expect(sample(800, 680, .5, .5, 6).mode).toBe("circle");
    for (const x of [0, .5, 1]) for (const y of [0, .5, 1]) {
      if (x !== .5 || y !== .5) expect(sample(800, 680, x, y, 6).mode).toBe("fan");
    }
    expect(sample(210, 600, 1, 1, 6).mode).toBe("list");
    expect(sample(800, 680, .5, .5, 0).mode).toBe("list");
    expect(sample(800, 680, .5, .5, 1).mode).toBe("circle");
  });
  it("keeps the launcher between the grip and study shortcut clear at each corner", () => {
    const area = { left: 0, top: 0, width: 800, height: 680 };
    for (const left of [0, 654]) for (const top of [0, 626]) {
      const dock = { left, top, width: 146, height: 54 };
      const layout = floatingLayout(area, dock, {left:left+51, top:top+5, width:44, height:44}, 6, 44);
      expect(layout.mode).toBe("fan");
      for (const r of layout.buttons) expect(r.left >= left + 154 || r.left + 52 <= left ||
        r.top >= top + 62 || r.top + 52 <= top).toBe(true);
    }
  });
  it("preserves angular order on two compact arcs in every corner", () => {
    for (const x of [0, 1]) for (const y of [0, 1]) {
      const layout = sample(800, 680, x, y, 6);
      const cx = 87 + x * 700 + 73, cy = 53 + y * 626 + 27;
      const start = y ? x ? Math.PI : 1.5 * Math.PI : x ? Math.PI / 2 : 0;
      layout.buttons.forEach((rect, i) => {
        const radius = i % 2 === 0 ? 112 : 173, angle = start + i * Math.PI / 10;
        expect(rect.width).toBe(44);
        expect(rect.height).toBe(44);
        expect(rect.left + 22).toBe(Math.round(cx + radius * Math.cos(angle)));
        expect(rect.top + 22).toBe(Math.round(cy + radius * Math.sin(angle)));
      });
    }
  });
  it("places the caption near each target while keeping the dock and all actions clear", () => {
    const area = { left: 87, top: 53, width: 800, height: 680 };
    for (const x of [0, .5, 1]) for (const y of [0, .5, 1]) {
      const layout = sample(800, 680, x, y, 6);
      const dock = { left: area.left + x * 700, top: area.top + y * 626, width: 100, height: 54 };
      const positions = structuredClone(layout.buttons);
      for (const [index, target] of positions.entries()) {
        const panel = actionCaption(area, dock, layout, index, 48.5);
        expect(panel.left >= area.left && panel.top >= area.top && panel.left + panel.width <= area.left + area.width &&
          panel.top + panel.height <= area.top + area.height).toBe(true);
        for (const rect of [dock, ...positions]) {
          const dx = Math.max(0, rect.left - panel.left - panel.width, panel.left - rect.left - rect.width);
          const dy = Math.max(0, rect.top - panel.top - panel.height, panel.top - rect.top - rect.height);
          expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(8);
          if (rect === target && (layout.mode === "circle" || x === 1 && y === 1)) expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(44);
        }
      }
      expect(layout.buttons).toEqual(positions);
    }
  });
  it("keeps all hitboxes, the caption and dock disjoint across counts, sizes and fractional anchors", () => {
    for (const n of [0, 1, 2, 5, 6, 9, 24, 200]) for (const w of [158, 264, 392, 860]) {
      for (const x of [0, .45, 1]) for (const y of [0, .3, 1]) sample(w, w * .85 + 116, x, y, n);
    }
  });
});
