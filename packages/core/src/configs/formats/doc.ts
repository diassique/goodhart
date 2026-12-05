import type { GateSetting, GateValue } from '../../types.ts';

export type PathSeg = string | number;

/** A parsed config document with line lookup. */
export interface ParsedDoc {
  value: GateValue | undefined;
  /** 1-based line of the value at `path`, or the closest known ancestor. */
  lineOf(path: PathSeg[]): number;
  /** Dot paths whose values could not be computed statically. */
  unresolved: Set<string>;
}

export function pathKey(path: PathSeg[]): string {
  let out = '';
  for (const seg of path) {
    if (typeof seg === 'number') out += `[${seg}]`;
    else out += out ? `.${seg}` : seg;
  }
  return out;
}

export function isObject(v: unknown): v is Record<string, GateValue> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function getIn(value: GateValue | undefined, path: PathSeg[]): GateValue | undefined {
  let cur: GateValue | undefined = value;
  for (const seg of path) {
    if (cur === undefined || cur === null) return undefined;
    if (typeof seg === 'number') {
      if (!Array.isArray(cur)) return undefined;
      cur = cur[seg];
    } else {
      if (!isObject(cur)) return undefined;
      cur = cur[seg];
    }
  }
  return cur;
}

/**
 * Flattens a subtree into settings: objects recurse, arrays are stored whole
 * (and objects inside arrays recurse with `key[i]`). `rename` maps the source path to the setting key.
 */
export function flatten(
  doc: ParsedDoc,
  from: PathSeg[] = [],
  out: Map<string, GateSetting> = new Map(),
  prefix: PathSeg[] = [],
): Map<string, GateSetting> {
  const root = getIn(doc.value, from);
  const rec = (v: GateValue | undefined, src: PathSeg[], dst: PathSeg[]) => {
    if (v === undefined) return;
    const key = pathKey(dst);
    const srcKey = pathKey(src);
    const resolved = ![...doc.unresolved].some((u) => u === srcKey || srcKey.startsWith(`${u}.`) || srcKey.startsWith(`${u}[`));
    if (isObject(v)) {
      if (key) out.set(key, { value: v, line: doc.lineOf(src), resolved });
      for (const [k, child] of Object.entries(v)) rec(child, [...src, k], [...dst, k]);
      return;
    }
    if (key) out.set(key, { value: v, line: doc.lineOf(src), resolved });
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (isObject(item) || Array.isArray(item)) rec(item, [...src, i], [...dst, i]);
      });
    }
  };
  rec(root, from, prefix);
  return out;
}

/** Unresolved paths under `from`, rewritten with `prefix`. */
export function unresolvedUnder(doc: ParsedDoc, from: PathSeg[], prefix: PathSeg[] = []): string[] {
  const f = pathKey(from);
  const p = pathKey(prefix);
  const out: string[] = [];
  for (const u of doc.unresolved) {
    if (f === '' || u === f || u.startsWith(`${f}.`) || u.startsWith(`${f}[`)) {
      const rest = f === '' ? u : u.slice(f.length).replace(/^\./, '');
      out.push(p && rest ? `${p}.${rest}` : p || rest);
    }
  }
  return out.sort();
}

export const EMPTY_DOC: ParsedDoc = { value: undefined, lineOf: () => 1, unresolved: new Set() };
