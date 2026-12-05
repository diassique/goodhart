import type { GateFacts, GateSetting } from '../../types.ts';
import { asList, type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject, type PathSeg } from '../formats/doc.ts';

const LIST_KEYS = ['select', 'extend-select', 'ignore', 'extend-ignore', 'exclude', 'extend-exclude', 'unfixable'];
const MAP_KEYS = ['per-file-ignores', 'extend-per-file-ignores'];

/** Ruff: raw `select` / `ignore` / `per-file-ignores` / `exclude` lists (no prefix expansion). */
export function ruff(f: ConfigFile): GateFacts | null {
  const doc = f.toml();
  const root: PathSeg[] = f.name === 'pyproject.toml' ? ['tool', 'ruff'] : [];
  if (getIn(doc.value, root) === undefined) return null;
  const out = new Map<string, GateSetting>();
  for (const sub of [[], ['lint']] as PathSeg[][]) {
    for (const key of LIST_KEYS) {
      const p = [...root, ...sub, key];
      const v = getIn(doc.value, p);
      if (v === undefined) continue;
      const prev = out.get(key);
      set(out, key, [...(prev ? asList(prev.value) : []), ...asList(v)], doc.lineOf(p));
    }
    for (const key of MAP_KEYS) {
      const p = [...root, ...sub, key];
      const v = getIn(doc.value, p);
      if (!isObject(v)) continue;
      for (const [glob, codes] of Object.entries(v)) set(out, `${key}.${glob}`, asList(codes), doc.lineOf([...p, glob]));
    }
  }
  return makeFacts('ruff', out);
}
