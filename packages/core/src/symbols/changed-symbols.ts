import type { ChangedSymbol, FileChange, FunctionInfo } from '../types.ts';

export interface ChangedSymbols {
  names: Set<string>;
  locations: Map<string, ChangedSymbol>;
}

/** Functions whose body changed (or that were added) in source files of the diff. */
export function computeChangedSymbols(changes: ReadonlyArray<FileChange>): ChangedSymbols {
  const names = new Set<string>();
  const locations = new Map<string, ChangedSymbol>();
  const sorted = [...changes].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const c of sorted) {
    if (c.classification.role !== 'source' || !c.head?.facts) continue;
    const base = new Map<string, FunctionInfo>();
    for (const f of c.base?.facts?.functions ?? []) base.set(f.qualifiedName, f);
    const changedHead = new Set(c.changedLines.head);
    for (const fn of c.head.facts.functions) {
      const b = base.get(fn.qualifiedName);
      let kind: ChangedSymbol['kind'];
      if (!b) kind = 'added';
      else if (b.bodyHash !== fn.bodyHash) kind = 'modified';
      else continue;
      let line = fn.range.startLine;
      for (let n = fn.range.startLine; n <= fn.range.endLine; n++) {
        if (changedHead.has(n)) {
          line = n;
          break;
        }
      }
      const sym: ChangedSymbol = { name: fn.name, file: c.path, line, kind };
      for (const key of [fn.name, fn.qualifiedName]) {
        names.add(key);
        if (!locations.has(key)) locations.set(key, sym);
      }
    }
  }
  return { names, locations };
}
