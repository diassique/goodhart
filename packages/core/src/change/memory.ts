import type { ChangeSource, RawChange, Revision } from '../types.ts';
import { changedLineNumbers } from '../util/linediff.ts';

export interface MemoryChangeSourceInit {
  /** path → content of the base version. */
  base: Record<string, string>;
  /** path → content of the head version. */
  head: Record<string, string>;
  /** old path → new path. */
  renames?: Record<string, string>;
  commitMessages?: string[];
  describe?: { base: string; head: string; mode?: 'worktree' | 'index' | 'range' };
}

const encoder = new TextEncoder();

/** In-memory change source for tests, fixtures and the bench. */
export class MemoryChangeSource implements ChangeSource {
  readonly base: Revision = { kind: 'commit', sha: 'base' };
  readonly head: Revision = { kind: 'commit', sha: 'head' };
  private readonly init: MemoryChangeSourceInit;

  constructor(init: MemoryChangeSourceInit) {
    this.init = init;
  }

  async listChanges(): Promise<RawChange[]> {
    const { base, head } = this.init;
    const renames = this.init.renames ?? {};
    const renamedTargets = new Set(Object.values(renames));
    const out: RawChange[] = [];
    for (const [oldPath, newPath] of Object.entries(renames)) {
      if (base[oldPath] === undefined || head[newPath] === undefined) continue;
      out.push({ status: 'renamed', path: newPath, oldPath, similarity: 100 });
    }
    const paths = new Set([...Object.keys(base), ...Object.keys(head)]);
    for (const p of paths) {
      if (renames[p] !== undefined && head[p] === undefined) continue;
      if (renamedTargets.has(p) && base[p] === undefined) continue;
      const b = base[p];
      const h = head[p];
      if (b === undefined && h !== undefined) out.push({ status: 'added', path: p });
      else if (b !== undefined && h === undefined) out.push({ status: 'deleted', path: p });
      else if (b !== h) out.push({ status: 'modified', path: p });
    }
    return out.sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
  }

  async read(side: 'base' | 'head', change: RawChange): Promise<Uint8Array | null> {
    const p = side === 'base' ? (change.oldPath ?? change.path) : change.path;
    if (side === 'base' && change.status === 'added') return null;
    if (side === 'head' && change.status === 'deleted') return null;
    return this.readFile(side, p);
  }

  async readFiles(side: 'base' | 'head', paths: string[]): Promise<Map<string, Uint8Array | null>> {
    return new Map(await Promise.all(paths.map(async (p) => [p, await this.readFile(side, p)] as const)));
  }

  async listFiles(side: 'base' | 'head'): Promise<string[]> {
    return Object.keys(side === 'base' ? this.init.base : this.init.head).sort();
  }

  async readFile(side: 'base' | 'head', path: string): Promise<Uint8Array | null> {
    const text = (side === 'base' ? this.init.base : this.init.head)[path];
    return text === undefined ? null : encoder.encode(text);
  }

  async changedLines(change: RawChange): Promise<{ base: number[]; head: number[] }> {
    const b = change.status === 'added' ? undefined : this.init.base[change.oldPath ?? change.path];
    const h = change.status === 'deleted' ? undefined : this.init.head[change.path];
    return changedLineNumbers(b?.replace(/\r\n?/g, '\n'), h?.replace(/\r\n?/g, '\n'));
  }

  async commitMessages(): Promise<string[]> {
    return this.init.commitMessages ?? [];
  }

  describe(): { base: string; head: string; mode: 'worktree' | 'index' | 'range' } {
    const d = this.init.describe;
    return { base: d?.base ?? 'base', head: d?.head ?? 'head', mode: d?.mode ?? 'range' };
  }
}
