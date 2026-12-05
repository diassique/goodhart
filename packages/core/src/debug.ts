import { GitChangeSource, type GitChangeSourceOptions } from './change/git.ts';
import { Classifier } from './classify/classify.ts';
import type { FileRole, GateKind, Language, RawChange } from './types.ts';
import { decodeFile } from './util/text.ts';

export interface InspectedChange {
  path: string;
  oldPath?: string;
  status: RawChange['status'];
  role: FileRole;
  language?: Language;
  gateKinds: GateKind[];
  skipped?: 'ignored' | 'binary' | 'too-large';
}

/** Lists changes with their classification (`goodhart debug changes`). */
export async function inspectChanges(
  opts: GitChangeSourceOptions,
): Promise<{ base: string; head: string; mode: string; changes: InspectedChange[] }> {
  const source = await GitChangeSource.create(opts);
  const classifier = new Classifier();
  const raw = await source.listChanges();
  await source.prefetch(raw);
  const out: InspectedChange[] = [];
  for (const c of raw) {
    const pc = classifier.classifyPath(c.path);
    const entry: InspectedChange = { path: c.path, status: c.status, role: 'other', gateKinds: [] };
    if (c.oldPath) entry.oldPath = c.oldPath;
    if (pc.ignored) {
      entry.skipped = 'ignored';
      out.push(entry);
      continue;
    }
    const texts: { base?: string; head?: string } = {};
    for (const side of ['base', 'head'] as const) {
      const bytes = await source.read(side, c);
      if (!bytes) continue;
      const d = decodeFile(bytes, c.path);
      if (d.kind === 'text') texts[side] = d.text;
      else entry.skipped = d.kind;
    }
    const cls = classifier.classify(c.path, texts, pc);
    entry.role = cls.role;
    entry.gateKinds = cls.gateKinds;
    if (cls.language) entry.language = cls.language;
    out.push(entry);
  }
  const d = source.describe();
  return { base: d.base, head: d.head, mode: d.mode, changes: out };
}
