import { GitChangeSource, type GitChangeSourceOptions } from './change/git.ts';
import { Classifier } from './classify/classify.ts';
import { loadConfig } from './config/source.ts';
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

export interface InspectOptions extends GitChangeSourceOptions {
  /** Path to `.goodhart.yml`, or false for the defaults; found automatically when omitted. */
  config?: string | false;
}

/** Lists changes with their classification (`goodhart debug changes`), using the same config as `analyze`. */
export async function inspectChanges(
  opts: InspectOptions,
): Promise<{ base: string; head: string; mode: string; changes: InspectedChange[] }> {
  const { config: configPath, ...gitOpts } = opts;
  const source = await GitChangeSource.create(gitOpts);
  const config = await loadConfig(source, { cwd: opts.cwd, ...(configPath !== undefined ? { config: configPath } : {}) }, source.root);
  const classifier = new Classifier({ tests: config.tests, ignore: config.ignore, include: [] });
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
