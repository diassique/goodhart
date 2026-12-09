import { existsSync, readFileSync } from 'node:fs';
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

/** Coding agents with a hook Goodhart can install. Facts about each are in docs/decisions/001-external-facts.md. */
export type Agent = 'claude' | 'codex' | 'cursor';
export type Scope = 'project' | 'local' | 'user';

export const AGENTS: ReadonlyArray<Agent> = ['claude', 'codex', 'cursor'];

/** Files that show a project uses an agent. Cursor also runs Claude Code hooks, so with both only claude is needed. */
const MARKERS: Record<Agent, string[]> = { claude: ['.claude', 'CLAUDE.md'], codex: ['.codex'], cursor: ['.cursor'] };

/** The agents a project is set up for, for `goodhart hook install` without a target. */
export function detectAgents(root: string): Agent[] {
  const found = AGENTS.filter((a) => MARKERS[a].some((m) => existsSync(path.join(root, m))));
  return found.includes('claude') ? found.filter((a) => a !== 'cursor') : found;
}
const SCOPES: Record<Agent, ReadonlyArray<Scope>> = {
  claude: ['project', 'local', 'user'],
  codex: ['project', 'user'],
  cursor: ['project', 'user'],
};
const SEVERITY_RANK = { high: 3, medium: 2, low: 1 };

/** Matches Goodhart's own hook commands for an agent, with or without a version (goodhart@0). */
const mark = (agent: Agent) => new RegExp(`\\bgoodhart(?:@\\S+)? hook run ${agent}\\b`);

export function hookFile(agent: Agent, scope: Scope, root: string, home = os.homedir(), env: NodeJS.ProcessEnv = {}): string {
  if (agent === 'claude') {
    if (scope === 'user') return path.join(home, '.claude', 'settings.json');
    return path.join(root, '.claude', scope === 'local' ? 'settings.local.json' : 'settings.json');
  }
  if (agent === 'codex')
    return scope === 'user'
      ? path.join(env.CODEX_HOME ?? path.join(home, '.codex'), 'hooks.json')
      : path.join(root, '.codex', 'hooks.json');
  return path.join(scope === 'user' ? home : root, '.cursor', 'hooks.json');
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

/** One registration: where it goes in the hook file and the value inserted there. */
interface Registration {
  event: string;
  command: string;
  value: unknown;
}

/** Claude Code and Codex nest commands in matcher groups; Cursor lists commands per event. */
function registrations(agent: Agent, base: string): Registration[] {
  const start = `${base} hook run ${agent} --event session-start`;
  const stop = `${base} hook run ${agent}`;
  if (agent === 'cursor') {
    return [
      { event: 'sessionStart', command: start, value: { command: start, timeout: 30 } },
      { event: 'stop', command: stop, value: { command: stop, timeout: 60 } },
    ];
  }
  const group = (command: string, timeout: number, matcher?: string) => ({
    ...(matcher ? { matcher } : {}),
    hooks: [{ type: 'command', command, timeout }],
  });
  return [
    { event: 'SessionStart', command: start, value: group(start, 30, agent === 'codex' ? 'startup' : undefined) },
    { event: 'Stop', command: stop, value: group(stop, 60) },
  ];
}

type Entry = { command?: string; hooks?: Array<{ command?: string }> };
const commandsOf = (entry: Entry) => [entry.command, ...(entry.hooks ?? []).map((h) => h.command)];

function checkScope(agent: Agent, scope: Scope): void {
  if (!SCOPES[agent].includes(scope)) {
    throw new GoodhartError('USAGE', `--scope ${scope} is not supported for ${agent} (expected ${SCOPES[agent].join(' | ')})`);
  }
}

/** The Claude Code hook files that Cursor (Grok Build) runs as well. */
function claudeHookFiles(root: string, home: string): string[] {
  return (['project', 'local', 'user'] as const)
    .map((s) => hookFile('claude', s, root, home))
    .filter((f) => existsSync(f) && mark('claude').test(readFileSync(f, 'utf8')));
}

export interface InstallOptions {
  home?: string;
  /** Install the Cursor hook even when Cursor already runs the Claude Code hook. */
  force?: boolean;
}

/** `goodhart hook install` without a target: installs the hooks of every agent the project is set up for. */
export async function installDetected(scope: Scope, io: Io, cwd: string, opts: InstallOptions = {}): Promise<number> {
  const agents = detectAgents(await repoRoot(cwd));
  if (agents.length === 0) {
    throw new GoodhartError(
      'USAGE',
      'No agent configuration found (.claude, CLAUDE.md, .codex or .cursor). Name one: goodhart hook install claude | codex | cursor | git',
    );
  }
  for (const agent of agents) {
    io.stdout(`${agent}:\n`);
    const code = await installAgent(agent, SCOPES[agent].includes(scope) ? scope : 'project', io, cwd, opts);
    if (code !== 0) return code;
  }
  return 0;
}

/** `goodhart hook install <agent>`. Edits the file with jsonc-parser to keep comments and formatting. */
export async function installAgent(agent: Agent, scope: Scope, io: Io, cwd: string, opts: InstallOptions = {}): Promise<number> {
  checkScope(agent, scope);
  const home = opts.home ?? os.homedir();
  const root = scope === 'user' ? cwd : await repoRoot(cwd);
  if (agent === 'cursor' && !opts.force) {
    const claude = claudeHookFiles(root, home);
    if (claude.length > 0) {
      io.stdout(
        `Cursor (Grok Build) already runs the Goodhart hook from ${claude.map((f) => path.relative(cwd, f) || f).join(', ')}, so nothing was added.\nA second hook would run Goodhart twice on every stop. Use --force to install the Cursor hook anyway.\n`,
      );
      return 0;
    }
  }
  const file = hookFile(agent, scope, root, home, io.env);
  let text = existsSync(file) ? await readFile(file, 'utf8') : agent === 'cursor' ? '{\n  "version": 1\n}\n' : '{}\n';
  const fmt = detectFormatting(text);
  const doc = (parseJsonc(text) ?? {}) as { hooks?: Record<string, Entry[]> };
  const added: string[] = [];
  for (const r of registrations(agent, await hookCommand(scope, root))) {
    const entries = doc.hooks?.[r.event] ?? [];
    if (entries.some((e) => commandsOf(e).some((c) => !!c && mark(agent).test(c)))) continue;
    text = applyEdits(text, modify(text, ['hooks', r.event, entries.length], r.value, { formattingOptions: fmt, isArrayInsertion: true }));
    added.push(`${r.event}: ${r.command}`);
  }
  if (added.length === 0) {
    io.stdout(`Goodhart hooks are already installed in ${file}\n`);
    return 0;
  }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text.endsWith('\n') ? text : `${text}\n`);
  const rel = scope === 'user' ? file : path.relative(cwd, file) || file;
  const lines = [`Updated ${rel}`, ...added.map((a) => `  + ${a}`), '', `Remove with: goodhart hook uninstall ${agent} --scope ${scope}`];
  if (scope === 'project')
    lines.push(`Commit ${path.relative(root, file).split(path.sep).join('/')} so the hook runs for everyone on the team.`);
  if (agent === 'codex') lines.push('Codex runs a new hook only after you trust it: open /hooks in Codex and trust the Goodhart hooks.');
  io.stdout(`${lines.join('\n')}\n`);
  return 0;
}

/** `goodhart hook uninstall <agent>`: removes only Goodhart entries and the arrays left empty. */
export async function uninstallAgent(agent: Agent, scope: Scope, io: Io, cwd: string, opts: InstallOptions = {}): Promise<number> {
  checkScope(agent, scope);
  const home = opts.home ?? os.homedir();
  const root = scope === 'user' ? cwd : await repoRoot(cwd);
  const file = hookFile(agent, scope, root, home, io.env);
  if (!existsSync(file)) {
    io.stdout(`Nothing to remove: ${file} does not exist\n`);
    return 0;
  }
  let text = await readFile(file, 'utf8');
  const fmt = detectFormatting(text);
  const doc = (parseJsonc(text) ?? {}) as { hooks?: Record<string, Entry[]> };
  const ours = (c: string | undefined) => !!c && mark(agent).test(c);
  let removed = 0;
  for (const [event, entries] of Object.entries(doc.hooks ?? {})) {
    if (!Array.isArray(entries)) continue;
    const count = entries.reduce((n, e) => n + commandsOf(e).filter(ours).length, 0);
    if (count === 0) continue;
    removed += count;
    const kept =
      agent === 'cursor'
        ? entries.filter((e) => !ours(e.command))
        : entries
            .map((e) => ({ ...e, hooks: (e.hooks ?? []).filter((h) => !ours(h.command)) }))
            .filter((e, i) => e.hooks.length > 0 || (entries[i]?.hooks ?? []).length === 0);
    text = applyEdits(text, modify(text, ['hooks', event], kept.length > 0 ? kept : undefined, { formattingOptions: fmt }));
  }
  if (removed === 0) {
    io.stdout(`No Goodhart hooks found in ${file}\n`);
    return 0;
  }
  const left = (parseJsonc(text) ?? {}) as { hooks?: Record<string, unknown> };
  if (left.hooks && Object.keys(left.hooks).length === 0)
    text = applyEdits(text, modify(text, ['hooks'], undefined, { formattingOptions: fmt }));
  await writeFile(file, text);
  io.stdout(`Removed ${removed} Goodhart hook${removed === 1 ? '' : 's'} from ${file}\n`);
  return 0;
}

/** The fields Goodhart reads from the hook input of any supported agent. */
interface HookInput {
  session_id?: string;
  conversation_id?: string;
  cwd?: string;
  workspace_roots?: string[];
  hook_event_name?: string;
  stop_hook_active?: boolean;
  status?: string;
}

export interface RunOptions {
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

/**
 * `goodhart hook run <agent>`. Never fails the agent because of a Goodhart error. Cursor (Grok Build) also runs the
 * Claude Code hook and sends its own field names, so every agent accepts both sets.
 */
export async function runAgent(agent: Agent, opts: RunOptions, io: Io): Promise<number> {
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
    // An aborted or failed Cursor turn is the user's decision, not a finished task.
    if (input.status !== undefined && input.status !== 'completed') return 0;
    const sessionId = input.session_id ?? input.conversation_id ?? 'default';
    const cwd = input.cwd ?? input.workspace_roots?.[0] ?? io.env.CURSOR_PROJECT_DIR ?? io.env.CLAUDE_PROJECT_DIR ?? io.cwd;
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
    if (event === 'session-start' || event === 'SessionStart' || event === 'sessionStart') {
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
    // Cursor continues the agent with a follow-up message; Claude Code and Codex with a block decision or exit code 2.
    if (agent === 'cursor') {
      io.stdout(`${JSON.stringify({ followup_message: reason })}\n`);
      return 0;
    }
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
