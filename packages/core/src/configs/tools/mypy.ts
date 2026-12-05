import type { GateFacts, GateSetting, GateValue } from '../../types.ts';
import { asList, type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject } from '../formats/doc.ts';
import { iniBool } from '../formats/ini.ts';

function iniValue(v: string): GateValue {
  const b = iniBool(v);
  if (b !== undefined) return b;
  const n = Number(v);
  return v !== '' && Number.isFinite(n) ? n : v;
}

/** mypy: global flags and per-module overrides (`overrides.<module>.<flag>`). */
export function mypy(f: ConfigFile): GateFacts | null {
  const out = new Map<string, GateSetting>();
  if (f.name === 'pyproject.toml') {
    const doc = f.toml();
    const root = getIn(doc.value, ['tool', 'mypy']);
    if (!isObject(root)) return null;
    for (const [k, v] of Object.entries(root)) {
      if (k === 'overrides') continue;
      set(out, k, v, doc.lineOf(['tool', 'mypy', k]));
    }
    const overrides = root.overrides;
    if (Array.isArray(overrides)) {
      overrides.forEach((o, i) => {
        if (!isObject(o)) return;
        for (const mod of asList(o.module)) {
          for (const [k, v] of Object.entries(o)) {
            if (k !== 'module') set(out, `overrides.${mod}.${k}`, v, doc.lineOf(['tool', 'mypy', 'overrides', i, k]));
          }
        }
      });
    }
    return makeFacts('mypy', out);
  }
  const sections = f.ini().filter((s) => s.name === 'mypy' || s.name.startsWith('mypy-'));
  if (sections.length === 0) return null;
  for (const s of sections) {
    if (s.name === 'mypy') {
      for (const [k, e] of s.entries) set(out, k, iniValue(e.value), e.line);
    } else {
      for (const mod of s.name.slice('mypy-'.length).split(',')) {
        for (const [k, e] of s.entries) set(out, `overrides.${mod.trim()}.${k}`, iniValue(e.value), e.line);
      }
    }
  }
  return makeFacts('mypy', out);
}
