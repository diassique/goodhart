import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { GoodhartError } from '../errors.ts';
import { catFileBatch } from '../git/cat-file-batch.ts';
import { parseDiffRaw } from '../git/diff-raw.ts';
import { git } from '../git/exec.ts';
import { EMPTY_TREE, hasHead, isShallow, mergeBase, repoRoot, resolveCommit, shortSha } from '../git/refs.ts';
import type { ChangeSource, RawChange, ReportWarning, Revision } from '../types.ts';
import { changedLineNumbers } from '../util/linediff.ts';

export interface GitChangeSourceOptions {
  cwd: string;
  /** Base ref (branch, tag, SHA). Undefined = HEAD. */
  base?: string;
  /** Head ref. Undefined = WORKTREE; 'INDEX' = staged; otherwise a ref (implies committed). */
  head?: string;
  staged?: boolean;
  committed?: boolean;
  /** Use merge-base(base, head) as the base (default true). */
  mergeBase?: boolean;
}

interface GitSourceInit {
  root: string;
  base: Revision;
  head: Revision;
  baseLabel: string;
  headLabel: string;
  mergeBaseSha?: string;
  warnings: ReportWarning[];
}

const decoder = new TextDecoder('utf-8', { fatal: false });

export class GitChangeSource implements ChangeSource {
  readonly root: string;
  readonly base: Revision;
  readonly head: Revision;
  private readonly baseLabel: string;
  private readonly headLabel: string;
  private readonly mergeBaseSha: string | undefined;
  private readonly warningList: ReportWarning[];
  private changesCache: RawChange[] | undefined;
  private readonly blobCache = new Map<string, Uint8Array | null>();

  private constructor(init: GitSourceInit) {
    this.root = init.root;
    this.base = init.base;
    this.head = init.head;
    this.baseLabel = init.baseLabel;
    this.headLabel = init.headLabel;
    this.mergeBaseSha = init.mergeBaseSha;
    this.warningList = init.warnings;
  }

  /** Resolves base and head from CLI-style options (see docs/cli.md, "What is compared"). */
  static async create(opts: GitChangeSourceOptions): Promise<GitChangeSource> {
    const root = await repoRoot(opts.cwd);
    const warnings: ReportWarning[] = [];
    const headExists = await hasHead(root);
    const useMergeBase = opts.mergeBase !== false;

    let head: Revision;
    let headLabel: string;
    let headSha: string | undefined;
    if (opts.staged || opts.head === 'INDEX') {
      head = { kind: 'index' };
      headLabel = 'INDEX';
    } else if (opts.head !== undefined && opts.head !== 'WORKTREE') {
      const sha = await resolveCommit(root, opts.head);
      if (!sha) {
        throw new GoodhartError('GIT', `head ref '${opts.head}' not found. Try: git fetch origin ${opts.head}`);
      }
      head = { kind: 'commit', sha };
      headSha = sha;
      headLabel = shortSha(sha);
    } else if (opts.committed) {
      if (!headExists) {
        head = { kind: 'empty' };
        headLabel = 'HEAD';
      } else {
        const sha = (await resolveCommit(root, 'HEAD')) as string;
        head = { kind: 'commit', sha };
        headSha = sha;
        headLabel = shortSha(sha);
      }
    } else {
      head = { kind: 'worktree' };
      headLabel = 'WORKTREE';
    }

    let base: Revision;
    let baseLabel: string;
    let mergeBaseSha: string | undefined;
    if (opts.base === undefined) {
      if (headExists) {
        const sha = (await resolveCommit(root, 'HEAD')) as string;
        base = { kind: 'commit', sha };
        mergeBaseSha = sha;
      } else {
        base = { kind: 'empty' };
      }
      baseLabel = 'HEAD';
    } else {
      const baseSha = await resolveCommit(root, opts.base);
      if (!baseSha) {
        throw new GoodhartError('GIT', `base ref '${opts.base}' not found. Try: git fetch origin ${opts.base.replace(/^origin\//, '')}`);
      }
      baseLabel = opts.base;
      const against = headSha ?? (headExists ? 'HEAD' : undefined);
      let effective = baseSha;
      if (useMergeBase && against) {
        const mb = await mergeBase(root, baseSha, against);
        if (mb) {
          effective = mb;
        } else {
          const shallow = await isShallow(root);
          warnings.push({
            code: shallow ? 'shallow-clone' : 'no-merge-base',
            message: shallow
              ? 'Shallow clone without a merge base: comparing against the base directly (--no-merge-base)'
              : 'No merge base found: comparing against the base directly (--no-merge-base)',
          });
        }
      }
      base = { kind: 'commit', sha: effective };
      mergeBaseSha = effective;
    }

    const init: GitSourceInit = { root, base, head, baseLabel, headLabel, warnings };
    if (mergeBaseSha) init.mergeBaseSha = mergeBaseSha;
    return new GitChangeSource(init);
  }

  private baseTreeish(): string {
    return this.base.kind === 'commit' ? this.base.sha : EMPTY_TREE;
  }

  async listChanges(): Promise<RawChange[]> {
    if (this.changesCache) return this.changesCache;
    const diffArgs = ['diff', '--raw', '-z', '--no-abbrev', '-M50%', '--no-ext-diff', '--ignore-submodules=all'];
    let args: string[];
    if (this.head.kind === 'commit') {
      args = [...diffArgs, this.baseTreeish(), this.head.sha];
    } else if (this.head.kind === 'index') {
      args = [...diffArgs, '--cached', this.baseTreeish()];
    } else if (this.head.kind === 'empty') {
      this.changesCache = [];
      return [];
    } else {
      args = [...diffArgs, this.baseTreeish()];
    }
    const r = await git(this.root, args);
    if (r.code !== 0) throw new GoodhartError('GIT', `git diff failed: ${r.stderr.trim()}`);
    const parsed = parseDiffRaw(r.stdout);
    this.warningList.push(...parsed.warnings);
    const changes = parsed.changes;
    if (this.head.kind === 'worktree') {
      const u = await git(this.root, ['ls-files', '--others', '--exclude-standard', '-z']);
      if (u.code === 0) {
        const known = new Set(changes.map((c) => c.path));
        for (const p of u.stdout.toString('utf8').split('\0')) {
          if (p && !known.has(p)) changes.push({ status: 'added', path: p });
        }
      }
    }
    changes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    this.changesCache = changes;
    return changes;
  }

  private specFor(side: 'base' | 'head', change: RawChange): string | null {
    if (side === 'base') {
      if (change.status === 'added') return null;
      if (change.baseOid) return change.baseOid;
      if (this.base.kind !== 'commit') return null;
      return `${this.base.sha}:${change.oldPath ?? change.path}`;
    }
    if (change.status === 'deleted') return null;
    if (this.head.kind === 'worktree') return null;
    if (change.headOid) return change.headOid;
    if (this.head.kind === 'index') return `:0:${change.path}`;
    if (this.head.kind === 'commit') return `${this.head.sha}:${change.path}`;
    return null;
  }

  /** Reads all blobs for the given changes with one cat-file call. */
  async prefetch(changes: RawChange[]): Promise<void> {
    const specs: string[] = [];
    for (const c of changes) {
      for (const side of ['base', 'head'] as const) {
        const spec = this.specFor(side, c);
        if (spec && !this.blobCache.has(spec)) specs.push(spec);
      }
    }
    if (specs.length === 0) return;
    const blobs = await catFileBatch(this.root, specs);
    for (const [k, v] of blobs) this.blobCache.set(k, v);
  }

  async read(side: 'base' | 'head', change: RawChange): Promise<Uint8Array | null> {
    if (side === 'head' && change.status === 'deleted') return null;
    if (side === 'base' && change.status === 'added') return null;
    if (side === 'head' && this.head.kind === 'worktree') return this.readWorktree(change.path);
    const spec = this.specFor(side, change);
    if (!spec) return null;
    if (!this.blobCache.has(spec)) {
      const blobs = await catFileBatch(this.root, [spec]);
      this.blobCache.set(spec, blobs.get(spec) ?? null);
    }
    return this.blobCache.get(spec) ?? null;
  }

  private async readWorktree(p: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await readFile(path.join(this.root, p)));
    } catch {
      return null;
    }
  }

  async listFiles(side: 'base' | 'head'): Promise<string[]> {
    const rev = side === 'base' ? this.base : this.head;
    let args: string[];
    if (rev.kind === 'commit') args = ['ls-tree', '-r', '-z', '--name-only', rev.sha];
    else if (rev.kind === 'index') args = ['ls-files', '-z', '--cached'];
    else if (rev.kind === 'worktree') args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
    else return [];
    const r = await git(this.root, args);
    if (r.code !== 0) return [];
    const files = r.stdout.toString('utf8').split('\0').filter(Boolean);
    if (rev.kind !== 'worktree') return files;
    // Files deleted in the working tree are still in the index.
    const deleted = new Set((await this.listChanges()).filter((c) => c.status === 'deleted').map((c) => c.path));
    return files.filter((f) => !deleted.has(f));
  }

  /** The `git cat-file` spec of a path at one side; null where the side has no git object (working tree, empty tree). */
  private fileSpec(side: 'base' | 'head', p: string): string | null {
    if (side === 'base') return this.base.kind === 'commit' ? `${this.base.sha}:${p}` : null;
    if (this.head.kind === 'index') return `:0:${p}`;
    return this.head.kind === 'commit' ? `${this.head.sha}:${p}` : null;
  }

  async readFile(side: 'base' | 'head', p: string): Promise<Uint8Array | null> {
    return (await this.readFiles(side, [p])).get(p) ?? null;
  }

  /** Reads several paths of one side with a single git process. */
  async readFiles(side: 'base' | 'head', paths: string[]): Promise<Map<string, Uint8Array | null>> {
    const out = new Map<string, Uint8Array | null>();
    if (side === 'head' && this.head.kind === 'worktree') {
      for (const p of paths) out.set(p, await this.readWorktree(p));
      return out;
    }
    const specs = new Map(paths.map((p) => [p, this.fileSpec(side, p)]));
    const missing = [...specs.values()].filter((s): s is string => s !== null && !this.blobCache.has(s));
    if (missing.length > 0) {
      const blobs = await catFileBatch(this.root, missing);
      for (const s of missing) this.blobCache.set(s, blobs.get(s) ?? null);
    }
    for (const [p, s] of specs) out.set(p, s ? (this.blobCache.get(s) ?? null) : null);
    return out;
  }

  async changedLines(change: RawChange): Promise<{ base: number[]; head: number[] }> {
    const [b, h] = await Promise.all([this.read('base', change), this.read('head', change)]);
    const bt = b ? decoder.decode(b).replace(/\r\n?/g, '\n') : undefined;
    const ht = h ? decoder.decode(h).replace(/\r\n?/g, '\n') : undefined;
    return changedLineNumbers(bt, ht);
  }

  async commitMessages(): Promise<string[]> {
    if (this.base.kind !== 'commit') return [];
    let headRef: string;
    if (this.head.kind === 'commit') headRef = this.head.sha;
    else if (await hasHead(this.root)) headRef = 'HEAD';
    else return [];
    if (headRef === this.base.sha) return [];
    const r = await git(this.root, ['log', '--format=%B%x00', `${this.base.sha}..${headRef}`]);
    if (r.code !== 0) return [];
    return r.stdout
      .toString('utf8')
      .split('\0')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  describe(): { base: string; head: string; mode: 'worktree' | 'index' | 'range'; mergeBase?: string } {
    const mode = this.head.kind === 'worktree' ? 'worktree' : this.head.kind === 'index' ? 'index' : 'range';
    const d: { base: string; head: string; mode: 'worktree' | 'index' | 'range'; mergeBase?: string } = {
      base: this.baseLabel,
      head: this.headLabel,
      mode,
    };
    if (this.mergeBaseSha) d.mergeBase = shortSha(this.mergeBaseSha);
    return d;
  }

  warnings(): ReportWarning[] {
    return this.warningList;
  }
}
