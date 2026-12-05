/**
 * Line diff (Myers O(ND)) returning the changed line numbers on each side (1-based).
 * Used by both change sources so that changed lines are computed the same way everywhere.
 */
export function changedLineNumbers(
  baseText: string | undefined,
  headText: string | undefined,
): {
  base: number[];
  head: number[];
} {
  const a = baseText === undefined ? [] : baseText.split('\n');
  const b = headText === undefined ? [] : headText.split('\n');
  if (baseText === undefined) return { base: [], head: b.map((_, i) => i + 1) };
  if (headText === undefined) return { base: a.map((_, i) => i + 1), head: [] };

  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) {
    suffix++;
  }
  const am = a.slice(prefix, a.length - suffix);
  const bm = b.slice(prefix, b.length - suffix);
  const { removed, added } = myers(am, bm);
  return {
    base: removed.map((i) => i + prefix + 1),
    head: added.map((i) => i + prefix + 1),
  };
}

const MAX_D = 20000;

function myers(a: string[], b: string[]): { removed: number[]; added: number[] } {
  const n = a.length;
  const m = b.length;
  if (n === 0) return { removed: [], added: b.map((_, i) => i) };
  if (m === 0) return { removed: a.map((_, i) => i), added: [] };
  const max = Math.min(n + m, MAX_D);
  const offset = max;
  const v = new Int32Array(2 * max + 2);
  const trace: Int32Array[] = [];
  let found = false;
  outer: for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0))) {
        x = v[offset + k + 1] ?? 0;
      } else {
        x = (v[offset + k - 1] ?? 0) + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = true;
        break outer;
      }
    }
  }
  if (!found) {
    // Pathological input: treat everything as changed.
    return { removed: a.map((_, i) => i), added: b.map((_, i) => i) };
  }
  const removed: number[] = [];
  const added: number[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d > 0; d--) {
    const vd = trace[d] as Int32Array;
    const k = x - y;
    let prevK: number;
    if (k === -d || (k !== d && (vd[offset + k - 1] ?? 0) < (vd[offset + k + 1] ?? 0))) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = vd[offset + prevK] ?? 0;
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      x--;
      y--;
    }
    if (x === prevX) added.push(prevY);
    else removed.push(prevX);
    x = prevX;
    y = prevY;
  }
  removed.reverse();
  added.reverse();
  return { removed, added };
}
