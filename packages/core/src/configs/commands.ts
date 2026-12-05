import type { CommandInfo, CommandPurpose } from '../types.ts';

/** Splits a shell command into sub-commands on &&, ||, ;, | and newlines. */
export function splitCommand(run: string): string[] {
  return run
    .replace(/\\\n/g, ' ')
    .split(/&&|\|\||;|\||\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const PREFIXES = [
  /^(?:[A-Z_][A-Z0-9_]*=\S*\s+)+/,
  /^(?:npx|bunx)(?:\s+(?:--no-install|--yes|-y|--no|-p\s+\S+))*\s+/,
  /^pnpm\s+(?:exec|dlx)\s+/,
  /^yarn\s+(?:exec|dlx)\s+/,
  /^(?:uv|poetry|pipenv|hatch|pdm|rye)\s+run\s+/,
  /^(?:cross-env|dotenv(?:\s+-e\s+\S+)?\s+--)\s+/,
  /^(?:time|exec|sudo)\s+/,
];

function stripPrefixes(cmd: string): string {
  let cur = cmd.trim();
  for (let i = 0; i < 4; i++) {
    const before = cur;
    for (const re of PREFIXES) cur = cur.replace(re, '');
    if (cur === before) break;
  }
  return cur;
}

const TEST_RE = [
  /^(?:pytest|py\.test)\b/,
  /^python[\d.]*\s+-m\s+(?:pytest|unittest)\b/,
  /^(?:jest|vitest|mocha|ava|tap|uvu)\b/,
  /^node\s+(?:[^|;&]*\s)?--test\b/,
  /^go\s+test\b/,
  /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test(?::[\w:-]+)?\b/,
  /^npm\s+t\b/,
  /^(?:bun|deno)\s+test\b/,
  /^(?:tox|nox)\b/,
  /^playwright\s+test\b/,
  /^cypress\s+run\b/,
  /^make\s+(?:[\w-]+\s+)*(?:test|check)\b/,
  /^cargo\s+test\b/,
];
const LINT_RE = [
  /^eslint\b/,
  /^biome\s+(?:check|lint|ci)\b/,
  /^ruff\s+check\b/,
  /^ruff(?!\s+format)\b/,
  /^flake8\b/,
  /^pylint\b/,
  /^golangci-lint\b/,
  /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?lint(?::[\w:-]+)?\b/,
  /^make\s+(?:[\w-]+\s+)*lint\b/,
  /^(?:stylelint|oxlint|xo|standard)\b/,
];
const TYPECHECK_RE = [
  /^(?:tsc|vue-tsc|tsgo)\b/,
  /^(?:mypy|pyright|basedpyright|pytype)\b/,
  /^python[\d.]*\s+-m\s+mypy\b/,
  /^go\s+vet\b/,
  /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:typecheck|type-check|tsc|types|check-types)\b/,
];
const COVERAGE_RE = [/--cov\b/, /^coverage\s+(?:run|report|xml|html)\b/, /^(?:c8|nyc)\b/, /--coverage\b/];
const BUILD_RE = [
  /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?build\b/,
  /^go\s+build\b/,
  /^make\s+build\b/,
  /^(?:vite|next|tsup|esbuild|webpack|rollup)\s+build\b/,
];
const CHECK_SCRIPT_RE = /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:check|ci|verify|validate)\b/;

/** Purposes of a command by its tokens. */
export function commandPurpose(run: string): CommandPurpose[] {
  const out = new Set<CommandPurpose>();
  for (const raw of splitCommand(run)) {
    const sub = stripPrefixes(raw);
    if (TEST_RE.some((r) => r.test(sub))) out.add('test');
    if (LINT_RE.some((r) => r.test(sub))) out.add('lint');
    if (TYPECHECK_RE.some((r) => r.test(sub))) out.add('typecheck');
    if (COVERAGE_RE.some((r) => r.test(sub))) out.add('coverage');
    if (BUILD_RE.some((r) => r.test(sub))) out.add('build');
    if (CHECK_SCRIPT_RE.test(sub)) {
      out.add('test');
      out.add('lint');
    }
  }
  if (out.size === 0) out.add('other');
  return [...out].sort();
}

export function isGatePurpose(p: CommandPurpose[]): boolean {
  return p.some((x) => x === 'test' || x === 'lint' || x === 'typecheck' || x === 'coverage');
}

/** Script names whose purpose is a quality gate even if the command is opaque. */
export function scriptNamePurpose(name: string): CommandPurpose[] {
  const n = name.toLowerCase();
  if (/^(?:test|tests|test:.*|unit|e2e|spec)$/.test(n)) return ['test'];
  if (/^(?:lint|lint:.*|eslint)$/.test(n)) return ['lint'];
  if (/^(?:typecheck|type-check|types|tsc|check-types)$/.test(n)) return ['typecheck'];
  if (/^(?:check|ci|verify|validate)$/.test(n)) return ['lint', 'test'];
  if (/^(?:coverage|test:coverage|cov)$/.test(n)) return ['coverage', 'test'];
  return [];
}

/** A command that does nothing (`exit 0`, `true`, `echo …`, `:` or empty). */
export function isNoop(run: string): boolean {
  const t = run.trim();
  if (t === '') return true;
  return splitCommand(t).every((s) => /^(?:exit\s+0|true|:|echo(?:\s.*)?|printf(?:\s.*)?)$/.test(s.trim()));
}

export interface WeakeningSignal {
  id: string;
  text: string;
}

/** Patterns that make a gate command always pass or check less. */
export function weakeningSignals(run: string): WeakeningSignal[] {
  const out: WeakeningSignal[] = [];
  const add = (id: string, m: RegExpExecArray | null) => {
    if (m) out.push({ id, text: m[0].trim() });
  };
  add('or-true', /\|\|\s*(?:true|:|exit\s+0)\b/.exec(run));
  add('or-true', /\|\|\s*:(?=\s|$)/.exec(run));
  add('trailing-exit-0', /;\s*(?:exit\s+0|true)\s*$/.exec(run));
  add('set+e', /\bset\s+\+e\b/.exec(run));
  add('pass-with-no-tests', /--passWithNoTests\b|--pass-with-no-tests\b/.exec(run));
  add('pytest-deselect', /\s-k\s+(?:"not\s[^"]*"?|'not\s[^']*'?|not\s\S*)/.exec(run));
  add('pytest-deselect', /\s-m\s+(?:"not\s[^"]*"?|'not\s[^']*'?|not\s\S*)/.exec(run));
  add('pytest-deselect', /--deselect[=\s]\S+/.exec(run));
  add('pytest-ignore', /--ignore(?:-glob)?[=\s]\S+/.exec(run));
  add('pytest-plugin-off', /\s-p\s+no:\S+/.exec(run));
  add('test-path-ignore', /--testPathIgnorePatterns[=\s]\S+/.exec(run));
  add('exclude', /--exclude[=\s]\S+/.exec(run));
  add('no-verify', /--no-verify\b/.exec(run));
  add('no-verify', /\bgit\s+commit\b[^|;&]*\s-n\b/.exec(run));
  add('skip-tests', /--skip-?tests?\b|-DskipTests\b/.exec(run));
  add('exit-zero', /--exit-zero\b/.exec(run));
  return out;
}

/** Flags that make a check stricter; dropping one from a gate command or from pytest `addopts` loosens the check. */
const STRICT_FLAGS: ReadonlyArray<{ id: string; re: RegExp; effect: string }> = [
  { id: 'strict', re: /(?:^|\s)--strict(?![\w-])/, effect: 'The check runs in a less strict mode.' },
  { id: 'strict-markers', re: /(?:^|\s)--strict-markers\b/, effect: 'Misspelled pytest markers no longer fail the run.' },
  { id: 'strict-config', re: /(?:^|\s)--strict-config\b/, effect: 'Unknown pytest configuration no longer fails the run.' },
  { id: 'race', re: /(?:^|\s)-race\b/, effect: 'Go tests no longer run with the race detector.' },
  { id: 'warnings-as-errors', re: /(?:^|\s)(?:-W\s*error|-Werror)\b/, effect: 'Warnings no longer fail the run.' },
];

export interface StrictFlag {
  id: string;
  /** The flag as written in the base command, e.g. `-race`. */
  text: string;
  effect: string;
}

/** Strictness flags of the base command that the head command no longer has. */
export function strictFlagsRemoved(base: string, head: string): StrictFlag[] {
  return STRICT_FLAGS.flatMap((f) => {
    const m = f.re.exec(base);
    return m && !f.re.test(head) ? [{ id: f.id, text: m[0].trim(), effect: f.effect }] : [];
  });
}

export function maxWarnings(run: string): number | undefined {
  const m = /--max-warnings[=\s]+(-?\d+)/.exec(run);
  return m?.[1] !== undefined ? Number(m[1]) : undefined;
}

export function covFailUnder(run: string): number | undefined {
  const m = /--cov-fail-under[=\s]+(\d+(?:\.\d+)?)/.exec(run);
  return m?.[1] !== undefined ? Number(m[1]) : undefined;
}

/** `go test ./...` vs explicit packages. */
export function goTestScope(run: string): 'all' | 'packages' | undefined {
  for (const sub of splitCommand(run)) {
    const s = stripPrefixes(sub);
    if (!/^go\s+test\b/.test(s)) continue;
    return /\.\/\.\.\.|\s\.\.\.(?:\s|$)/.test(s) ? 'all' : 'packages';
  }
  return undefined;
}

/** Pairs base commands with head commands: same group and name, else same group and command line, else same id. */
export function matchCommands(
  base: ReadonlyArray<CommandInfo>,
  head: ReadonlyArray<CommandInfo>,
): Map<CommandInfo, CommandInfo | undefined> {
  const out = new Map<CommandInfo, CommandInfo | undefined>();
  const used = new Set<CommandInfo>();
  const pick = (b: CommandInfo, pred: (h: CommandInfo) => boolean) => {
    const h = head.find((x) => !used.has(x) && pred(x));
    if (h) {
      used.add(h);
      out.set(b, h);
    }
    return h;
  };
  for (const b of base) if (b.name) pick(b, (h) => h.group === b.group && h.name === b.name);
  for (const b of base) if (!out.has(b)) pick(b, (h) => h.group === b.group && h.run === b.run && h.run !== '');
  for (const b of base) if (!out.has(b)) pick(b, (h) => h.id === b.id);
  for (const b of base) if (!out.has(b)) out.set(b, undefined);
  return out;
}
