import type { GateFacts, GateSetting } from '../../types.ts';
import { type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject, type PathSeg } from '../formats/doc.ts';

function kebab(k: string): string {
  return k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/** nyc / c8: `check-coverage`, `lines`, `branches`, `functions`, `statements`, `exclude`, `include`. */
export function nyc(f: ConfigFile): GateFacts | null {
  let doc = f.doc();
  let root: PathSeg[] = [];
  if (f.name === 'package.json') {
    doc = f.json();
    root = getIn(doc.value, ['nyc']) !== undefined ? ['nyc'] : getIn(doc.value, ['c8']) !== undefined ? ['c8'] : [];
    if (root.length === 0) return null;
  }
  const body = getIn(doc.value, root);
  if (!isObject(body)) return null;
  const out = new Map<string, GateSetting>();
  for (const [k, v] of Object.entries(body)) set(out, kebab(k), v, doc.lineOf([...root, k]));
  return makeFacts('nyc', out);
}
