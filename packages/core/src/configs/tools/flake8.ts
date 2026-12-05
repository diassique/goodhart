import type { GateFacts, GateSetting } from '../../types.ts';
import { type ConfigFile, makeFacts, set } from '../file.ts';
import { iniList } from '../formats/ini.ts';

const LIST_KEYS = ['ignore', 'extend-ignore', 'select', 'extend-select', 'exclude', 'extend-exclude'];

/** Flake8 `[flake8]` section in .flake8 / setup.cfg / tox.ini. */
export function flake8(f: ConfigFile): GateFacts | null {
  const section = f.ini().find((s) => s.name === 'flake8');
  if (!section) return null;
  const out = new Map<string, GateSetting>();
  for (const [rawKey, entry] of section.entries) {
    const key = rawKey.replace(/_/g, '-');
    if (LIST_KEYS.includes(key)) set(out, key, iniList(entry.value), entry.line);
    else if (key === 'per-file-ignores') {
      for (const line of entry.value.split('\n')) {
        const m = /^\s*([^:]+?)\s*:\s*(.+)$/.exec(line);
        if (m?.[1] && m[2]) set(out, `per-file-ignores.${m[1]}`, iniList(m[2]), entry.line);
      }
    } else if (key === 'max-line-length' || key === 'max-complexity') {
      const n = Number(entry.value);
      if (Number.isFinite(n)) set(out, key, n, entry.line);
    }
  }
  return makeFacts('flake8', out);
}
