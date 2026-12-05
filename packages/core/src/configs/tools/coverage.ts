import type { GateFacts, GateSetting } from '../../types.ts';
import { asList, type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject } from '../formats/doc.ts';
import { iniBool, iniList } from '../formats/ini.ts';

const LIST_KEYS = new Set(['omit', 'include', 'source', 'exclude_lines', 'exclude_also', 'partial_branches']);

/** coverage.py: `run.*` and `report.*` (fail_under, omit, exclude_lines). */
export function coverage(f: ConfigFile): GateFacts | null {
  const out = new Map<string, GateSetting>();
  if (f.name === 'pyproject.toml') {
    const doc = f.toml();
    const root = getIn(doc.value, ['tool', 'coverage']);
    if (!isObject(root)) return null;
    for (const section of ['run', 'report']) {
      const body = root[section];
      if (!isObject(body)) continue;
      for (const [k, v] of Object.entries(body)) {
        set(out, `${section}.${k}`, LIST_KEYS.has(k) ? asList(v) : v, doc.lineOf(['tool', 'coverage', section, k]));
      }
    }
    return makeFacts('coverage', out);
  }
  const prefix = f.name === '.coveragerc' ? '' : 'coverage:';
  let found = false;
  for (const s of f.ini()) {
    if (prefix && !s.name.startsWith(prefix)) continue;
    const section = s.name.slice(prefix.length);
    if (section !== 'run' && section !== 'report') continue;
    found = true;
    for (const [k, e] of s.entries) {
      if (LIST_KEYS.has(k)) set(out, `${section}.${k}`, iniList(e.value), e.line);
      else {
        const b = iniBool(e.value);
        const n = Number(e.value);
        set(out, `${section}.${k}`, b ?? (e.value !== '' && Number.isFinite(n) ? n : e.value), e.line);
      }
    }
  }
  return found ? makeFacts('coverage', out) : null;
}
