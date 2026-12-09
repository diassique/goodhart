import { exitCodeFor, GoodhartError, inspectChanges, VERSION } from '@goodhart/core';
import { type CAC, type Command, cac } from 'cac';
import { type CheckFlags, runCheck } from './commands/check.ts';
import { runDemo } from './commands/demo.ts';
import { runInit } from './commands/init.ts';
import { runExplain, runRules } from './commands/rules.ts';
import { AGENTS, type Agent, installAgent, installDetected, runAgent, type Scope, uninstallAgent } from './hook/agent.ts';
import { type GitHookType, installGit, uninstallGit } from './hook/git.ts';
import { type Io, processIo } from './io.ts';

function addCheckOptions(cmd: Command): Command {
  return cmd
    .option('--base <ref>', 'Branch, tag or SHA to compare against (same as the positional argument)')
    .option('--head <ref>', 'Revision to check instead of the working tree (implies --committed)')
    .option('--staged', 'Compare HEAD with the index (for pre-commit)')
    .option('--committed', 'Do not include uncommitted changes')
    .option('--no-merge-base', 'Compare against the base directly, without merge-base')
    .option('--format <fmt>', 'pretty | json | sarif | markdown | github | agent', { default: 'pretty' })
    .option('--output <file>', 'Write the report to a file')
    .option('--fail-on <level>', 'high | medium | low | none (default: high)')
    .option('--min-confidence <level>', 'Hide findings below this confidence (default: medium)')
    .option('--config <path>', 'Path to .goodhart.yml (--no-config: defaults only)')
    .option('--rule <id=level>', 'Override a rule, repeatable: --rule tests/retry-or-timeout-raised=off')
    .option('--include <glob>', 'Only analyze matching paths (repeatable)')
    .option('--exclude <glob>', 'Skip matching paths (repeatable)')
    .option('--max-findings <n>', 'Truncate the output (JSON always has the full list)', { default: 200 })
    .option('--show-allowed', 'Show allowed findings in pretty output')
    .option('--quiet', 'Print only the summary line')
    .option('--color', 'Force colors')
    .option('--no-color', 'Disable colors')
    .option('--cwd <dir>', 'Working directory')
    .option('--debug', 'Stage timings and skipped files on stderr')
    .option('--deterministic', 'Report durationMs as 0, so JSON output is identical between runs');
}

function checkFlags(base: string | undefined, options: Record<string, unknown>, noConfig: boolean): CheckFlags {
  const flags = { ...options } as CheckFlags & Record<string, unknown>;
  if (base !== undefined && flags.base === undefined) flags.base = String(base);
  if (noConfig) flags.config = false;
  return flags;
}

function build(io: Io, argv: string[], noConfig: boolean, result: { code: number; run?: () => Promise<number> }): CAC {
  const cli = cac('goodhart');
  const runCheckWith = (base: string | undefined, options: Record<string, unknown>) => {
    result.run = () => runCheck(checkFlags(base, options, noConfig), io, argv);
  };
  addCheckOptions(cli.command('[base]', 'Check changes for weakened quality gates (default command)')).action(runCheckWith);
  addCheckOptions(cli.command('check [base]', 'Check changes for weakened quality gates')).action(runCheckWith);
  cli
    .command('hook <action> [target]', 'install | uninstall | run a hook for: claude | codex | cursor | git (install finds the agents)')
    .option('--scope <scope>', 'project | local (claude only) | user', { default: 'project' })
    .option('--type <type>', 'pre-commit | pre-push (git)', { default: 'pre-commit' })
    .option('--event <event>', 'Hook event for run: stop (default) | session-start')
    .option('--force', 'Install the cursor hook even though Cursor already runs the Claude Code hook')
    .option('--cwd <dir>', 'Working directory')
    .action((action: string, target: string | undefined, options: Record<string, unknown>) => {
      result.run = async () => {
        const cwd = typeof options.cwd === 'string' ? options.cwd : io.cwd;
        if (target === undefined) {
          if (action !== 'install')
            throw new GoodhartError('USAGE', `goodhart hook ${action} needs a target: ${[...AGENTS, 'git'].join(' | ')}`);
          return installDetected(String(options.scope) as Scope, io, cwd, { force: options.force === true });
        }
        const scope = String(options.scope) as Scope;
        const type = String(options.type) as GitHookType;
        if (target !== 'git' && !AGENTS.includes(target as Agent)) {
          throw new GoodhartError('USAGE', `Unknown hook target: ${target} (expected ${[...AGENTS, 'git'].join(' | ')})`);
        }
        if (!['project', 'local', 'user'].includes(scope)) throw new GoodhartError('USAGE', `Invalid --scope: ${scope}`);
        if (!['pre-commit', 'pre-push'].includes(type)) throw new GoodhartError('USAGE', `Invalid --type: ${type}`);
        const agent = target === 'git' ? undefined : (target as Agent);
        const install = { force: options.force === true };
        if (action === 'install') return agent ? installAgent(agent, scope, io, cwd, install) : installGit(type, io, cwd);
        if (action === 'uninstall') return agent ? uninstallAgent(agent, scope, io, cwd) : uninstallGit(type, io, cwd);
        if (action === 'run') {
          if (agent) return runAgent(agent, typeof options.event === 'string' ? { event: options.event } : {}, io);
          const flags: CheckFlags = type === 'pre-push' ? { committed: true, cwd } : { staged: true, cwd };
          return runCheck(flags, io, argv);
        }
        throw new GoodhartError('USAGE', `Unknown hook action: ${action} (expected install | uninstall | run)`);
      };
    });
  cli
    .command('rules', 'List rules with severity, status and precision')
    .option('--json', 'JSON output')
    .action((options: { json?: boolean }) => {
      result.run = async () => runRules(options, io);
    });
  cli.command('explain <rule-id>', 'Show the documentation of a rule').action((id: string) => {
    result.run = async () => runExplain(id, io);
  });
  cli
    .command('demo', 'Show what Goodhart reports on a built-in example (no repository needed)')
    .option('--color', 'Force colors')
    .option('--no-color', 'Disable colors')
    .action(() => {
      result.run = () => runDemo(io, argv);
    });
  cli
    .command('init', 'Create .goodhart.yml with commented defaults')
    .option('--force', 'Overwrite an existing file')
    .option('--cwd <dir>', 'Working directory')
    .action((options: { force?: boolean; cwd?: string }) => {
      result.run = () => runInit(options, io);
    });
  cli
    .command('debug <what>', 'debug changes: print how each changed file is classified, as JSON')
    .option('--base <ref>', 'Branch, tag or SHA to compare against')
    .option('--staged', 'Compare HEAD with the index')
    .option('--config <path>', 'Path to .goodhart.yml (--no-config: defaults only)')
    .option('--cwd <dir>', 'Working directory')
    .action((what: string, options: { base?: string; staged?: boolean; config?: string; cwd?: string }) => {
      result.run = async () => {
        if (what !== 'changes') throw new GoodhartError('USAGE', `Unknown debug command: ${what} (expected changes)`);
        const config = noConfig ? false : options.config;
        const r = await inspectChanges({
          cwd: options.cwd ?? io.cwd,
          ...(options.base ? { base: options.base } : {}),
          ...(options.staged ? { staged: true } : {}),
          ...(config !== undefined ? { config } : {}),
        });
        io.stdout(`${JSON.stringify(r, null, 2)}\n`);
        return 0;
      };
    });
  // cac shows "(default: true)" for every --no-* flag and pads descriptions with trailing spaces.
  cli.help((sections) => sections.map((s) => ({ ...s, body: s.body.replaceAll(' (default: true)', '').replace(/ +$/gm, '') })));
  cli.version(VERSION, '-v, --version');
  return cli;
}

/** Runs the CLI and returns the exit code. */
export async function main(argv: string[], io: Io = processIo()): Promise<number> {
  const result: { code: number; run?: () => Promise<number> } = { code: 0 };
  if (argv.length === 1 && (argv[0] === '--version' || argv[0] === '-v')) {
    io.stdout(`${VERSION}\n`);
    return 0;
  }
  try {
    // `--no-config` is handled here: cac cannot combine it with `--config <path>`.
    const noConfig = argv.includes('--no-config');
    const args = argv.filter((a) => a !== '--no-config');
    const cli = build(io, args, noConfig, result);
    const parsed = cli.parse(['node', 'goodhart', ...args], { run: false });
    if (parsed.options.help || parsed.options.h || parsed.options.version || parsed.options.v) return 0;
    await cli.runMatchedCommand();
    if (!result.run) {
      io.stderr('Unknown command. Run goodhart --help.\n');
      return 2;
    }
    return await result.run();
  } catch (e) {
    if (e instanceof GoodhartError) {
      io.stderr(`goodhart: ${e.message}\n${e.hint ? `${e.hint}\n` : ''}`);
      return exitCodeFor(e.code);
    }
    if (e instanceof Error && e.name === 'CACError') {
      io.stderr(`goodhart: ${e.message}\nRun goodhart --help for usage.\n`);
      return 2;
    }
    io.stderr(`goodhart: internal error: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
    return 3;
  }
}
