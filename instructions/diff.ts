export interface LineChange {
  kind: "same" | "add" | "remove";
  line: string;
  before?: number;
  after?: number;
}
/** Bound alignment memory for long documents; preserve exact reconstruction on both sides. */
export function lineDiff(left: string, right: string): LineChange[] {
  const a = left.replace(/\r\n/gu, "\n").split("\n"),
    b = right.replace(/\r\n/gu, "\n").split("\n");
  const rows: LineChange[] = [];
  let i = 0,
    j = 0;
  function take(kind: LineChange["kind"]) {
    const line = kind === "add" ? b[j] : a[i];
    rows.push({
      kind,
      line,
      before: kind !== "add" ? ++i : undefined,
      after: kind !== "remove" ? ++j : undefined,
    });
  }
  while (i < a.length && j < b.length && a[i] === b[j]) take("same");
  let endA = a.length,
    endB = b.length;
  while (endA > i && endB > j && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const startA = i,
    startB = j,
    width = endB - j + 1,
    cells = (endA - i + 1) * width;
  if (cells <= 1_000_000) {
    const lcs = new Uint16Array(cells),
      pos = (x: number, y: number) => (x - startA) * width + y - startB;
    for (let x = endA - 1; x >= i; x--)
      for (let y = endB - 1; y >= j; y--)
        lcs[pos(x, y)] =
          a[x] === b[y]
            ? 1 + lcs[pos(x + 1, y + 1)]
            : Math.max(lcs[pos(x + 1, y)], lcs[pos(x, y + 1)]);
    while (i < endA && j < endB)
      take(
        a[i] === b[j]
          ? "same"
          : lcs[pos(i + 1, j)] >= lcs[pos(i, j + 1)]
            ? "remove"
            : "add",
      );
  }
  while (i < endA) take("remove");
  while (j < endB) take("add");
  while (i < a.length) take("same");
  return rows;
}
