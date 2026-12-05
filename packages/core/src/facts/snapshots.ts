/** One stored snapshot: a Jest/Vitest `exports[…]` entry or a syrupy `# name:` block. */
export interface SnapshotEntry {
  name: string;
  value: string;
  /** 1-based line where the entry starts. */
  line: number;
}

const JEST_ENTRY = /^exports\[`((?:\\.|[^\\`])*)`\] = `((?:\\.|[^\\`])*)`;$/gm;

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/**
 * The entries of a snapshot file, or null for a file that is a single snapshot as a whole (Go golden files and other
 * formats without named entries).
 */
export function snapshotEntries(path: string, text: string): SnapshotEntry[] | null {
  if (path.endsWith('.snap')) {
    return [...text.matchAll(JEST_ENTRY)].map((m) => ({ name: m[1] ?? '', value: m[2] ?? '', line: lineAt(text, m.index) }));
  }
  if (path.endsWith('.ambr')) {
    const out: SnapshotEntry[] = [];
    const lines = text.split('\n');
    let current: SnapshotEntry | null = null;
    lines.forEach((l, i) => {
      const name = /^# name: (.+)$/.exec(l);
      if (name) current = { name: name[1] ?? '', value: '', line: i + 1 };
      else if (l === '# ---') {
        if (current) out.push(current);
        current = null;
      } else if (current) current.value += `${l}\n`;
    });
    return out;
  }
  return null;
}
