import type { GateFacts, GateSetting, GateValue } from '../../types.ts';
import { asList, type ConfigFile, makeFacts, set, unresolved } from '../file.ts';
import { getIn, isObject, type ParsedDoc, type PathSeg } from '../formats/doc.ts';

/** Normalizes an ESLint severity: 0|"off" → 0, 1|"warn" → 1, 2|"error" → 2, [level, …] → level. */
export function eslintSeverity(v: GateValue | undefined): number | undefined {
  const level = Array.isArray(v) ? v[0] : v;
  if (level === 0 || level === 'off') return 0;
  if (level === 1 || level === 'warn') return 1;
  if (level === 2 || level === 'error') return 2;
  return undefined;
}

function addRules(doc: ParsedDoc, rulesPath: PathSeg[], out: Map<string, GateSetting>): void {
  const rules = getIn(doc.value, rulesPath);
  if (!isObject(rules)) return;
  for (const [name, v] of Object.entries(rules)) {
    const sev = eslintSeverity(v);
    if (sev !== undefined) set(out, `rules.${name}`, sev, doc.lineOf([...rulesPath, name]));
  }
}

function legacy(doc: ParsedDoc, root: PathSeg[], out: Map<string, GateSetting>): void {
  addRules(doc, [...root, 'rules'], out);
  const ext = getIn(doc.value, [...root, 'extends']);
  if (ext !== undefined) set(out, 'extends', asList(ext), doc.lineOf([...root, 'extends']));
  const ignore = getIn(doc.value, [...root, 'ignorePatterns']);
  if (ignore !== undefined) set(out, 'ignorePatterns', asList(ignore), doc.lineOf([...root, 'ignorePatterns']));
  const overrides = getIn(doc.value, [...root, 'overrides']);
  if (Array.isArray(overrides)) {
    for (let i = 0; i < overrides.length; i++) addRules(doc, [...root, 'overrides', i, 'rules'], out);
  }
}

/** ESLint flat and legacy configs, and package.json#eslintConfig. */
export function eslint(f: ConfigFile): GateFacts | null {
  const out = new Map<string, GateSetting>();
  if (f.name === 'package.json') {
    const doc = f.json();
    if (getIn(doc.value, ['eslintConfig']) === undefined) return null;
    legacy(doc, ['eslintConfig'], out);
    return makeFacts('eslint', out);
  }
  const doc = f.doc();
  if (/^eslint\.config\./.test(f.name)) {
    const value = doc.value;
    const items = Array.isArray(value) ? value : value !== undefined ? [value] : [];
    const ignores: string[] = [];
    let ignoresLine = 1;
    items.forEach((item, i) => {
      if (!isObject(item)) return;
      const base: PathSeg[] = Array.isArray(value) ? [i] : [];
      const keys = Object.keys(item);
      if (keys.length === 1 && keys[0] === 'ignores') {
        ignores.push(...asList(item.ignores));
        ignoresLine = doc.lineOf([...base, 'ignores']);
        return;
      }
      addRules(doc, [...base, 'rules'], out);
    });
    if (ignores.length > 0) set(out, 'ignores', ignores, ignoresLine);
    return makeFacts('eslint', out, unresolved(doc));
  }
  legacy(doc, [], out);
  return makeFacts('eslint', out, unresolved(doc));
}
