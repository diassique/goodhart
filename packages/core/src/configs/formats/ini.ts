export interface IniEntry {
  value: string;
  line: number;
}
export interface IniSection {
  name: string;
  line: number;
  entries: Map<string, IniEntry>;
}

/** Minimal INI parser: sections, `key = value` / `key: value`, indented continuation lines, `#`/`;` comments. */
export function parseIni(text: string): IniSection[] {
  const sections: IniSection[] = [];
  let current: IniSection = { name: '', line: 1, entries: new Map() };
  sections.push(current);
  let lastKey: string | undefined;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] as string;
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith(';')) {
      if (trimmed === '') lastKey = undefined;
      continue;
    }
    const header = /^\[([^\]]+)\]\s*(?:[#;].*)?$/.exec(trimmed);
    if (header?.[1] && !/^\s/.test(raw)) {
      current = { name: header[1].trim(), line: i + 1, entries: new Map() };
      sections.push(current);
      lastKey = undefined;
      continue;
    }
    if (/^\s/.test(raw) && lastKey !== undefined) {
      const entry = current.entries.get(lastKey);
      if (entry) entry.value = entry.value ? `${entry.value}\n${trimmed}` : trimmed;
      continue;
    }
    const kv = /^([^=:]*)[=:](.*)$/.exec(trimmed);
    if (kv?.[1] !== undefined && kv[1].trim() !== '') {
      const key = kv[1].trim().toLowerCase();
      const value = (kv[2] ?? '').replace(/\s[#;].*$/, '').trim();
      current.entries.set(key, { value, line: i + 1 });
      lastKey = key;
    }
  }
  return sections.filter((s) => s.name !== '' || s.entries.size > 0);
}

/** Splits an INI list value on commas and newlines. */
export function iniList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function iniBool(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  const v = value.trim().toLowerCase();
  if (['true', 'yes', 'on', '1'].includes(v)) return true;
  if (['false', 'no', 'off', '0'].includes(v)) return false;
  return undefined;
}
