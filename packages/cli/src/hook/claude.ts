import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  analyze,
  type Finding,
  formatAgent,
  GoodhartError,
  gitDir,
  hasHead,
  isAncestor,
  type ResolvedConfig,
  repoRoot,
  resolveCommit,
} from '@goodhart/core';
import { applyEdits, type FormattingOptions, modify, parse as parseJsonc } from 'jsonc-parser';
import type { Io } from '../io.ts';
import { loadState, saveState, session, statePath } from './state.ts';

export type Scope = 'project' | 'local' | 'user';
/** Matches Goodhart's own hook commands, with or without a version (goodhart@0). */
const MARK = /\bgoodhart(?:@\S+)? hook run claude\b/;
const isGoodhart = (command: string | undefined) => !!command && MARK.test(command);
const SEVERITY_RANK = { high: 3, medium: 2, low: 1 };

export function settingsFile(scope: Scope, root: string, home = os.homedir()): string {
  if (scope === 'user') return path.join(home, '.claude', 'settings.json');
  return path.join(root, '.claude', scope === 'local' ? 'settings.local.json' : 'settings.json');
}

async function hasLocalDependency(root: string): Promise<boolean> {
  try {
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
    return !!(pkg.devDependencies?.goodhart ?? pkg.dependencies?.goodhart);
  } catch {
    return false;
  }
}

export async function hookCommand(scope: Scope, root: string): Promise<string> {
  if (scope !== 'user' && (await hasLocalDependency(root))) return 'npx --no-install goodhart';
  return 'npx -y goodhart@0';
}

function detectFormatting(text: string): FormattingOptions {
  const m = /\n([ \t]+)"/.exec(text);
  const indent = m?.[1] ?? '  ';
  return {
    insertSpaces: !indent.startsWith('\t'),
    tabSize: indent.startsWith('\t') ? 1 : indent.length,
    eol: text.includes('\r\n') ? '\r\n' : '\n',
  };
}

interface HookGroup {
  matcher?: string;
  hooks?: Array<{ type?: string; command?: string; timeout?: number }>;
}

/** `goodhart hook install claude`. Edits settings with jsonc-parser to keep formatting. */
export async function installClaude(scope: Scope, io: Io, cwd: string, home?: string): Promise<number> {
  const root = scope === 'user' ? cwd : await repoRoot(cwd);
  const file = settingsFile(scope, root, home);
  let text = existsSync(file) ? await readFile(file, 'utf8') : '{}\n';
  const fmt = detectFormatting(text);
  const settings = (parseJsonc(text) ?? {}) as { hooks?: Record<string, HookGroup[]> };
  const base = await hookCommand(scope, root);
  const entries: Array<[string, string, number]> = [
    ['SessionStart', `${base} hook run claude --event session-start`, 30],
    ['Stop', `${base} hook run claude`, 60],
  ];
  const added: string[] = [];
  for (const [event, command, timeout] of entries) {
    const groups = settings.hooks?.[event] ?? [];
    if (groups.some((g) => g.hooks?.some((h) => isGoodhart(h.command)))) continue;
    const edits = modify(
      text,
      ['hooks', event, groups.length],
      { hooks: [{ type: 'command', command, timeout }] },
      { formattingOptions: fmt, isArrayInsertion: true },
    );
    text = applyEdits(text, edits);
    added.push(`${event}: ${command}`);
  }
  if (added.length === 0) {
    io.stdout(`Goodhart hooks are already installed in ${file}\n`);
    return 0;
  }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text.endsWith('\n') ? text : `${text}\n`);
  const rel = scope === 'user' ? file : path.relative(cwd, file) || file;
  const lines = [`Updated ${rel}`, ...added.map((a) => `  + ${a}`), '', `Remove with: goodhart hook uninstall claude --scope ${scope}`];
  if (scope === 'project') lines.push('Commit .claude/settings.json so the hook runs for everyone on the team.');
  io.stdout(`${lines.join('\n')}\n`);
  return 0;
}

/** `goodhart hook uninstall claude`: removes only Goodhart entries and arrays left empty. */
export async function uninstallClaude(scope: Scope, io: Io, cwd: string, home?: string): Promise<number> {
  const root = scope === 'user' ? cwd : await repoRoot(cwd);
  const file = settingsFile(scope, root, home);
  if (!existsSync(file)) {
    io.stdout(`Nothing to remove: ${file} does not exist\n`);
    return 0;
  }
  let text = await readFile(file, 'utf8');
  const fmt = detectFormatting(text);
  const settings = (parseJsonc(text) ?? {}) as { hooks?: Record<string, HookGroup[]> };
  let removed = 0;
  for (const [event, groups] of Object.entries(settings.hooks ?? {})) {
    if (!Array.isArray(groups)) continue;
    const kept = groups
      .map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !isGoodhart(h.command)) }))
      .filter((g, i) => g.hooks.length > 0 || (groups[i]?.hooks ?? []).length === 0);
    const before = groups.reduce((n, g) => n + (g.hooks ?? []).filter((h) => isGoodhart(h.command)).length, 0);
    if (before === 0) continue;
    removed += before;
    text = applyEdits(text, modify(text, ['hooks', event], kept.length > 0 ? kept : undefined, { formattingOptions: fmt }));
  }
  if (removed === 0) {
    io.stdout(`No Goodhart hooks found in ${file}\n`);
    return 0;
  }
  await writeFile(file, text);
  io.stdout(`Removed ${removed} Goodhart hook${removed === 1 ? '' : 's'} from ${file}\n`);
  return 0;
}

interface HookInput {
  session_id?: string;
  cwd?: string;
  hook_event_name?: string;
  stop_hook_active?: boolean;
}

export interface RunClaudeOptions {
  event?: string;
  now?: Date;
}

/** Resolves with 'timeout' once `ms()` has elapsed; `ms` may change while waiting (config loads late). */
function timeout<T>(p: Promise<T>, ms: () => number): Promise<T | 'timeout'> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const poll = setInterval(() => {
      if (Date.now() - start >= ms()) {
        clearInterval(poll);
        resolve('timeout');
      }
    }, 50);
    p.then(
      (v) => {
        clearInterval(poll);
        resolve(v);
      },
      (e) => {
        clearInterval(poll);
        reject(e);
      },
    );
  });
}

/** `goodhart hook run claude`. Never fails the agent because of a Goodhart error. */
export async function runClaude(opts: RunClaudeOptions, io: Io): Promise<number> {
  try {
    if (io.env.GOODHART_DISABLE === '1') {
      io.stderr('Goodhart disabled by GOODHART_DISABLE\n');
      return 0;
    }
    const raw = (await io.readStdin(5000)).trim();
    if (!raw) return 0;
    let input: HookInput;
    try {
      input = JSON.parse(raw) as HookInput;
    } catch {
      io.stderr('Goodhart: hook input is not valid JSON; skipping\n');
      return 0;
    }
    const sessionId = input.session_id ?? 'default';
    const cwd = input.cwd ?? io.env.CLAUDE_PROJECT_DIR ?? io.cwd;
    let root: string;
    try {
      root = await repoRoot(cwd);
    } catch {
      return 0;
    }
    const stateFile = statePath(await gitDir(root));
    const now = opts.now ?? new Date();
    const state = await loadState(stateFile);
    const s = session(state, sessionId, now);
    s.updatedAt = now.toISOString();
    const event = opts.event ?? input.hook_event_name;
    if (event === 'session-start' || event === 'SessionStart') {
      const head = (await hasHead(root)) ? await resolveCommit(root, 'HEAD') : null;
      if (head) s.baseSha = head;
      s.blocks = 0;
      s.lastFingerprints = [];
      await saveState(stateFile, state, now);
      return 0;
    }
    const debug = io.env.GOODHART_DEBUG === '1' ? (m: string) => io.stderr(`[goodhart] ${m}\n`) : undefined;
    if (input.stop_hook_active === true) debug?.('stop_hook_active=true');
    let base: string | undefined;
    if (s.baseSha && (await hasHead(root)) && (await isAncestor(root, s.baseSha, 'HEAD'))) base = s.baseSha;
    let config: ResolvedConfig | undefined;
    const analysis = analyze({
      cwd: root,
      ...(base ? { base, mergeBase: false } : {}),
      onConfig: (c) => {
        config = c;
      },
      ...(debug ? { debug } : {}),
    });
    const result = await timeout(analysis, () => config?.hook.timeoutMs ?? 10_000);
    if (result === 'timeout') {
      io.stderr('Goodhart: analysis timed out; not blocking. Run `npx goodhart` to review.\n');
      return 0;
    }
    const report = result;
    const hook = config?.hook ?? { blockOn: 'high', maxBlocksPerSession: 3, timeoutMs: 10_000, protocol: 'json' as const };
    const threshold = SEVERITY_RANK[hook.blockOn];
    const blocking: Finding[] = report.findings.filter((f) => SEVERITY_RANK[f.severity] >= threshold);
    const also = report.findings.filter((f) => SEVERITY_RANK[f.severity] < threshold);
    if (blocking.length === 0) {
      s.blocks = 0;
      s.lastFingerprints = [];
      await saveState(stateFile, state, now);
      return 0;
    }
    const fingerprints = blocking.map((f) => f.fingerprint).sort();
    if (s.blocks >= hook.maxBlocksPerSession) {
      await saveState(stateFile, state, now);
      io.stderr(
        `Goodhart: ${blocking.length} unresolved finding${blocking.length === 1 ? '' : 's'} remain; run \`npx goodhart\` to review.\n`,
      );
      return 0;
    }
    const unchanged = s.lastFingerprints.length > 0 && s.lastFingerprints.join(',') === fingerprints.join(',');
    s.blocks += 1;
    s.lastFingerprints = fingerprints;
    await saveState(stateFile, state, now);
    const reason = formatAgent(report, { blocking, also, unchanged });
    if (hook.protocol === 'exit2') {
      io.stderr(reason);
      return 2;
    }
    io.stdout(`${JSON.stringify({ decision: 'block', reason })}\n`);
    return 0;
  } catch (e) {
    io.stderr(`Goodhart: internal error, not blocking: ${e instanceof GoodhartError || e instanceof Error ? e.message : String(e)}\n`);
    return 0;
  }
}
