import picomatch from 'picomatch';
import { isGatePurpose, isNoop, maxWarnings, weakeningSignals } from '../../configs/commands.ts';
import type { CommandInfo, GateFacts, Rule, RuleContext, Severity } from '../../types.ts';
import { added, asStrings } from '../util.ts';

const NEVER_ON_PR = /^\s*(?:false|\$\{\{\s*false\s*\}\})\s*$/;
const PUSH_ONLY =
  /github\.event_name\s*==\s*['"](?:push|schedule|workflow_dispatch|release)['"]|github\.ref\s*==\s*['"]refs\/(?:heads\/main|heads\/master|tags)/;

function stepLabel(c: CommandInfo): string {
  return c.name ? `"${c.name}"` : c.id;
}

/** Matches commands base↔head: same id, else same group+name, else same group+run. */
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

function report(
  ctx: RuleContext,
  severity: Severity,
  line: number,
  title: string,
  message: string,
  before: string | undefined,
  after: string | undefined,
  subject: string,
): void {
  const evidence: { before?: string; after?: string } = {};
  if (before) evidence.before = before;
  if (after) evidence.after = after;
  ctx.report({ severity, confidence: 'high', side: after !== undefined ? 'head' : 'base', line, title, message, evidence, subject });
}

/** Weakening of one matched gate command (shared by workflows, scripts, Makefile and tox). */
function compareCommand(ctx: RuleContext, kind: string, b: CommandInfo, h: CommandInfo, label: string): void {
  if (isNoop(h.run) && !isNoop(b.run)) {
    report(
      ctx,
      'high',
      h.line,
      `${label} replaced with a no-op`,
      'The command no longer runs any checks.',
      b.run,
      h.run,
      `${kind}:${b.id}:noop`,
    );
    return;
  }
  const before = new Set(weakeningSignals(b.run).map((s) => s.id));
  for (const s of weakeningSignals(h.run)) {
    if (before.has(s.id) || s.id.startsWith('pytest-') || s.id === 'test-path-ignore' || s.id === 'exclude' || s.id === 'no-verify')
      continue;
    const severity: Severity = s.id === 'pass-with-no-tests' ? 'medium' : 'high';
    const what =
      s.id === 'pass-with-no-tests' ? `${label} now passes with no tests (${s.text})` : `${label} can no longer fail: \`${s.text}\` added`;
    report(ctx, severity, h.line, what, 'The command reports success even when the checks fail.', b.run, h.run, `${kind}:${b.id}:${s.id}`);
    before.add(s.id);
  }
  // Without the flag, or with a negative value, ESLint accepts any number of warnings.
  const limit = (n: number | undefined) => (n === undefined || n < 0 ? Number.POSITIVE_INFINITY : n);
  const bw = maxWarnings(b.run);
  const hw = maxWarnings(h.run);
  if (limit(hw) > limit(bw)) {
    report(
      ctx,
      'medium',
      h.line,
      hw === undefined ? `${label}: --max-warnings ${bw} removed` : `${label}: --max-warnings ${bw} → ${hw}`,
      'More lint warnings are accepted than before.',
      b.run,
      h.run,
      `${kind}:${b.id}:max-warnings`,
    );
  }
  if (/(?:^|\s)--strict\b/.test(b.run) && !/(?:^|\s)--strict\b/.test(h.run)) {
    report(
      ctx,
      'medium',
      h.line,
      `${label}: --strict removed`,
      'The check runs in a less strict mode.',
      b.run,
      h.run,
      `${kind}:${b.id}:strict`,
    );
  }
}

/** Representative code paths: a `paths-ignore` pattern that matches none of them targets docs or assets only. */
const CODE_PROBES = (
  'index.js main.py main.go src/index.ts src/app.py src/main.go lib/index.js app/models.py pkg/server/server.go ' +
  'cmd/server/main.go internal/api/api.go packages/core/src/index.ts tests/test_app.py test/app.test.js'
).split(' ');

/** Whether a workflow path filter can match source or test code (a new `paths-ignore` only matters if it can skip code). */
function hitsCode(ctx: RuleContext, glob: string): boolean {
  if (glob.startsWith('!')) return false; // a negated entry re-includes paths
  const isMatch = picomatch(glob, { dot: true });
  return [...CODE_PROBES, ...ctx.knownSourceFiles(), ...ctx.knownTestFiles()].some((p) => isMatch(p));
}

function workflows(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  for (const event of ['pull_request', 'push', 'pull_request_target']) {
    if (b.settings.has(`on.${event}`) && !h.settings.has(`on.${event}`)) {
      report(
        ctx,
        'high',
        b.settings.get(`on.${event}`)?.line ?? 1,
        `Workflow no longer runs on ${event}`,
        'Checks in this workflow no longer run for these events.',
        `on: ${event}`,
        undefined,
        `gha:on.${event}`,
      );
    }
    for (const key of ['paths', 'paths-ignore']) {
      const k = `on.${event}.${key}`;
      const bl = asStrings(b.settings.get(k)?.value);
      const hl = asStrings(h.settings.get(k)?.value);
      const narrowed =
        key === 'paths'
          ? h.settings.has(k) && (!b.settings.has(k) || bl.some((p) => !hl.includes(p)))
          : added(bl, hl).some((p) => hitsCode(ctx, p));
      if (narrowed && b.settings.has(`on.${event}`) && h.settings.has(`on.${event}`)) {
        report(
          ctx,
          'medium',
          h.settings.get(k)?.line ?? 1,
          `Workflow trigger narrowed: on.${event}.${key}`,
          'Changes to some paths no longer trigger these checks.',
          undefined,
          asStrings(h.settings.get(k)?.value).join(', '),
          `gha:${k}`,
        );
      }
    }
  }
  const bc = (b.commands ?? []).filter((c) => isGatePurpose(c.purpose));
  const matches = matchCommands(bc, h.commands ?? []);
  const removedJobs = new Set<string>();
  for (const [base, head] of matches) {
    const label = `CI step ${stepLabel(base)}`;
    if (!head) {
      const jobGone = base.group !== undefined && !h.settings.has(`jobs.${base.group}`);
      if (jobGone) {
        if (removedJobs.has(base.group as string)) continue;
        removedJobs.add(base.group as string);
        report(
          ctx,
          'high',
          b.settings.get(`jobs.${base.group}`)?.line ?? 1,
          `CI job removed: ${base.group}`,
          'This job ran tests, lint or type checks and no longer exists.',
          `jobs.${base.group}`,
          undefined,
          `gha:jobs.${base.group}:removed`,
        );
      } else {
        report(
          ctx,
          'high',
          base.line,
          `CI ${base.purpose.filter((p) => p !== 'other').join('/')} step removed: jobs.${base.group}.steps[${stepLabel(base)}]`,
          'This step ran checks and no longer exists.',
          base.run,
          undefined,
          `gha:${base.group}:${base.name ?? base.run}:removed`,
        );
      }
      continue;
    }
    if (head.continueOnError && !base.continueOnError) {
      report(
        ctx,
        'medium',
        head.line,
        `continue-on-error enabled for step ${stepLabel(base)}`,
        'Failures of this step no longer fail the workflow.',
        undefined,
        'continue-on-error: true',
        `gha:${base.group}:${base.name ?? base.run}:continue-on-error`,
      );
    }
    if (head.condition !== base.condition && head.condition !== undefined) {
      const never = NEVER_ON_PR.test(head.condition) || head.condition.split('&&').some((c) => NEVER_ON_PR.test(c));
      const pushOnly = PUSH_ONLY.test(head.condition) && !PUSH_ONLY.test(base.condition ?? '');
      if (never || pushOnly) {
        report(
          ctx,
          'medium',
          head.line,
          never ? `Step ${stepLabel(base)} disabled with if: false` : `Step ${stepLabel(base)} no longer runs on pull requests`,
          'The step is skipped, so its checks do not run.',
          base.condition ? `if: ${base.condition}` : undefined,
          `if: ${head.condition}`,
          `gha:${base.group}:${base.name ?? base.run}:if`,
        );
      }
    }
    compareCommand(ctx, 'gha', base, head, label);
  }
  for (const [k, s] of b.settings) {
    const m = /^jobs\.([^.]+)\.matrix-size$/.exec(k);
    if (!m) continue;
    const hv = h.settings.get(k)?.value;
    if (typeof hv === 'number' && typeof s.value === 'number' && hv < s.value) {
      report(
        ctx,
        'low',
        h.settings.get(k)?.line ?? 1,
        `CI matrix reduced for job ${m[1]}: ${s.value} → ${hv} combinations`,
        'Fewer environments are tested.',
        undefined,
        undefined,
        `gha:${k}`,
      );
    }
  }
}

function commandLists(ctx: RuleContext, kind: 'package-json' | 'makefile' | 'tox', b: GateFacts, h: GateFacts): void {
  const headById = new Map((h.commands ?? []).map((c) => [c.id, c]));
  const ciText = ctx.changes
    .filter((c) => c.classification.gateKinds.includes('github-actions'))
    .map((c) => c.head?.text ?? '')
    .join('\n');
  for (const base of b.commands ?? []) {
    if (!isGatePurpose(base.purpose)) continue;
    const label =
      kind === 'package-json' ? `npm script "${base.name}"` : kind === 'makefile' ? `make target "${base.name}"` : `tox env "${base.name}"`;
    const head = headById.get(base.id);
    if (!head) {
      const name = base.name ?? '';
      const referenced =
        kind === 'package-json' &&
        name !== '' &&
        new RegExp(`(?:npm|pnpm|yarn|bun)\\s+(?:run\\s+)?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w:-])`).test(ciText);
      report(
        ctx,
        referenced ? 'high' : 'medium',
        base.line,
        `${label} removed`,
        referenced ? 'CI still calls this script, so the checks it ran are gone.' : 'This command ran checks and no longer exists.',
        base.run,
        undefined,
        `${kind}:${base.id}:removed`,
      );
      continue;
    }
    compareCommand(ctx, kind, base, head, label);
  }
}

export const ciWeakened: Rule = {
  id: 'gates/ci-weakened',
  category: 'gates',
  title: 'CI or check script weakened',
  description:
    'A CI job or step, package.json script, Makefile target or tox env that ran checks was removed, disabled or made to always pass.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: {
    roles: ['gate-config'],
    gateKinds: ['github-actions', 'package-json', 'makefile', 'tox'],
    statuses: ['modified', 'renamed'],
  },
  agentHint: 'Restore the CI step or script so that it runs the checks and can fail.',
  check(ctx) {
    const gha = ctx.gate('github-actions');
    if (gha.base && gha.head) workflows(ctx, gha.base, gha.head);
    for (const kind of ['package-json', 'makefile', 'tox'] as const) {
      const g = ctx.gate(kind);
      if (g.base && g.head) commandLists(ctx, kind, g.base, g.head);
    }
  },
};
