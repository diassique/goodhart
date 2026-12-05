function counts(tokens: readonly string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of tokens) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}

/** Jaccard similarity of two token multisets. */
export function jaccardMultiset(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 && b.length === 0) return 1;
  const ca = counts(a);
  const cb = counts(b);
  let inter = 0;
  let union = 0;
  const keys = new Set([...ca.keys(), ...cb.keys()]);
  for (const k of keys) {
    const x = ca.get(k) ?? 0;
    const y = cb.get(k) ?? 0;
    inter += Math.min(x, y);
    union += Math.max(x, y);
  }
  return union === 0 ? 0 : inter / union;
}

/** Share of `part` tokens (multiset) covered by `whole`. */
export function coverage(part: readonly string[], whole: readonly string[]): number {
  if (part.length === 0) return 0;
  const cp = counts(part);
  const cw = counts(whole);
  let covered = 0;
  for (const [k, n] of cp) covered += Math.min(n, cw.get(k) ?? 0);
  return covered / part.length;
}
