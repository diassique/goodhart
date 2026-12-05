import type { GateFacts, GateSetting, GateValue } from '../../types.ts';
import { asList, type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject } from '../formats/doc.ts';

function level(v: GateValue | undefined): string | undefined {
  if (typeof v === 'string') return v;
  if (isObject(v) && typeof v.level === 'string') return v.level;
  return undefined;
}

/** Biome: `linter.enabled`, `linter.rules.<group>.<rule>` levels, `files.ignore` / `files.includes`. */
export function biome(f: ConfigFile): GateFacts {
  const doc = f.json();
  const out = new Map<string, GateSetting>();
  const enabled = getIn(doc.value, ['linter', 'enabled']);
  if (enabled !== undefined) set(out, 'linter.enabled', enabled, doc.lineOf(['linter', 'enabled']));
  const rules = getIn(doc.value, ['linter', 'rules']);
  if (isObject(rules)) {
    for (const [group, groupValue] of Object.entries(rules)) {
      if (group === 'recommended' || group === 'all' || group === 'preset') {
        set(out, `linter.rules.${group}`, groupValue, doc.lineOf(['linter', 'rules', group]));
        continue;
      }
      const gl = level(groupValue);
      if (gl !== undefined) set(out, `linter.rules.${group}`, gl, doc.lineOf(['linter', 'rules', group]));
      if (!isObject(groupValue)) continue;
      for (const [rule, rv] of Object.entries(groupValue)) {
        const l = rule === 'recommended' || rule === 'all' || rule === 'preset' ? rv : level(rv);
        if (l !== undefined) set(out, `linter.rules.${group}.${rule}`, l, doc.lineOf(['linter', 'rules', group, rule]));
      }
    }
  }
  for (const key of ['ignore', 'includes', 'include']) {
    const v = getIn(doc.value, ['files', key]);
    if (v !== undefined) set(out, `files.${key}`, asList(v), doc.lineOf(['files', key]));
    const lv = getIn(doc.value, ['linter', key]);
    if (lv !== undefined) set(out, `linter.${key}`, asList(lv), doc.lineOf(['linter', key]));
  }
  return makeFacts('biome', out);
}
