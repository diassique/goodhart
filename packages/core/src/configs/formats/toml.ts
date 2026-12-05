import { parse } from 'smol-toml';
import type { GateValue } from '../../types.ts';
import type { ParsedDoc, PathSeg } from './doc.ts';

function toGate(v: unknown): GateValue {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'bigint') return Number(v);
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(toGate);
  if (typeof v === 'object') {
    const out: Record<string, GateValue> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = toGate(x);
    return out;
  }
  return String(v);
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Parses TOML; line numbers are found by searching for section headers and keys (approximate). */
export function parseToml(text: string): ParsedDoc & { errors: number } {
  let value: GateValue | undefined;
  let errors = 0;
  try {
    value = toGate(parse(text));
  } catch {
    errors = 1;
    value = undefined;
  }
  const lines = text.split('\n');
  return {
    value,
    errors,
    unresolved: new Set(),
    lineOf(path: PathSeg[]) {
      const keys = path.filter((p): p is string => typeof p === 'string');
      for (let n = keys.length; n > 0; n--) {
        const section = keys.slice(0, n - 1);
        const key = keys[n - 1] as string;
        let start = 0;
        if (section.length > 0) {
          const header = new RegExp(`^\\s*\\[\\[?\\s*${section.map(escapeRe).join('\\s*\\.\\s*')}\\s*\\]\\]?\\s*(?:#.*)?$`);
          const idx = lines.findIndex((l) => header.test(l));
          if (idx === -1) continue;
          start = idx + 1;
        }
        const keyRe = new RegExp(`^\\s*(?:"${escapeRe(key)}"|${escapeRe(key)})\\s*=`);
        for (let i = start; i < lines.length; i++) {
          const l = lines[i] as string;
          if (i > start && section.length > 0 && /^\s*\[/.test(l)) break;
          if (keyRe.test(l)) return i + 1;
        }
        const tableHeader = new RegExp(`^\\s*\\[\\[?\\s*${keys.slice(0, n).map(escapeRe).join('\\s*\\.\\s*')}\\s*\\]\\]?`);
        const h = lines.findIndex((l) => tableHeader.test(l));
        if (h !== -1) return h + 1;
      }
      return 1;
    },
  };
}
