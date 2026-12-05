import { gitWithInput } from './exec.ts';

/**
 * Reads many objects with one `git cat-file --batch` call.
 * Specs are `<oid>` or `<rev>:<path>` (no newlines allowed). Missing objects map to null.
 */
export async function catFileBatch(root: string, specs: string[]): Promise<Map<string, Uint8Array | null>> {
  const result = new Map<string, Uint8Array | null>();
  const unique = [...new Set(specs)].filter((s) => !s.includes('\n'));
  if (unique.length === 0) return result;
  const r = await gitWithInput(root, ['cat-file', '--batch'], `${unique.join('\n')}\n`);
  const buf = r.stdout;
  let pos = 0;
  for (const spec of unique) {
    const nl = buf.indexOf(0x0a, pos);
    if (nl === -1) {
      result.set(spec, null);
      continue;
    }
    const header = buf.subarray(pos, nl).toString('utf8');
    pos = nl + 1;
    if (header.endsWith(' missing') || header.endsWith(' ambiguous')) {
      result.set(spec, null);
      continue;
    }
    const m = /^[0-9a-f]+ (\w+) (\d+)$/.exec(header);
    if (!m) {
      result.set(spec, null);
      continue;
    }
    const size = Number(m[2]);
    const content = buf.subarray(pos, pos + size);
    pos += size + 1;
    result.set(spec, m[1] === 'blob' ? new Uint8Array(content) : null);
  }
  return result;
}
