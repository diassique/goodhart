import type { GateFacts, GateSetting } from '../../types.ts';
import { asList, type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject } from '../formats/doc.ts';
import { iniList } from '../formats/ini.ts';

/** Pylint (basic): the union of `disable` / `enable` lists. */
export function pylint(f: ConfigFile): GateFacts | null {
  const out = new Map<string, GateSetting>();
  if (f.name === 'pyproject.toml') {
    const doc = f.toml();
    const root = getIn(doc.value, ['tool', 'pylint']);
    if (!isObject(root)) return null;
    for (const [section, body] of Object.entries(root)) {
      if (!isObject(body)) continue;
      for (const key of ['disable', 'enable']) {
        if (body[key] === undefined) continue;
        const prev = out.get(key);
        set(out, key, [...(prev ? asList(prev.value) : []), ...asList(body[key])], doc.lineOf(['tool', 'pylint', section, key]));
      }
    }
    return makeFacts('pylint', out);
  }
  for (const s of f.ini()) {
    for (const key of ['disable', 'enable']) {
      const e = s.entries.get(key);
      if (!e) continue;
      const prev = out.get(key);
      set(out, key, [...(prev ? asList(prev.value) : []), ...iniList(e.value)], e.line);
    }
  }
  return makeFacts('pylint', out);
}
