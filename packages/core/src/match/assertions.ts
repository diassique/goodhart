import type { Assertion, AssertionPair, TestPair } from '../types.ts';

/** Matches assertions inside a matched test pair, greedily and in order. */
export function matchAssertions(pair: TestPair): AssertionPair[] {
  const base = pair.base.assertions;
  const head = pair.head.assertions;
  const usedBase = new Array<boolean>(base.length).fill(false);
  const usedHead = new Array<boolean>(head.length).fill(false);
  const out: AssertionPair[] = [];

  const step = (n: 1 | 2 | 3, accept: (b: Assertion, h: Assertion) => boolean) => {
    for (let i = 0; i < base.length; i++) {
      if (usedBase[i]) continue;
      const b = base[i] as Assertion;
      if (b.actual === undefined) continue;
      for (let j = 0; j < head.length; j++) {
        if (usedHead[j]) continue;
        const h = head[j] as Assertion;
        if (h.actual !== b.actual || !accept(b, h)) continue;
        usedBase[i] = true;
        usedHead[j] = true;
        out.push({ base: b, head: h, step: n });
        break;
      }
    }
  };
  step(1, (b, h) => b.kind === h.kind);
  step(2, (b, h) => b.family === h.family);
  step(3, () => true);
  // Step 4: assertions without `actual`, by position and kind.
  for (let i = 0; i < base.length; i++) {
    if (usedBase[i]) continue;
    const b = base[i] as Assertion;
    if (b.actual !== undefined) continue;
    for (let j = 0; j < head.length; j++) {
      if (usedHead[j]) continue;
      const h = head[j] as Assertion;
      if (h.actual !== undefined || h.kind !== b.kind) continue;
      usedBase[i] = true;
      usedHead[j] = true;
      out.push({ base: b, head: h, step: 4 });
      break;
    }
  }
  base.forEach((b, i) => {
    if (!usedBase[i]) out.push({ base: b });
  });
  head.forEach((h, j) => {
    if (!usedHead[j]) out.push({ head: h });
  });
  return out;
}
