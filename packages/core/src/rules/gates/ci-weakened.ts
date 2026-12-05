import picomatch from 'picomatch';
import { isGatePurpose, isNoop, matchCommands, maxWarnings, strictFlagsRemoved, weakeningSignals } from '../../configs/commands.ts';
import type { CommandInfo, GateFacts, Rule, RuleContext, Severity } from '../../types.ts';
import { added, asStrings, reportCommand, settingEvidence } from '../util.ts';

const NEVER_ON_PR = /^\s*(?:false|\$\{\{\s*false\s*\}\})\s*$/;
const PUSH_ONLY =
  /github\.event_name\s*==\s*['"](?:push|schedule|workflow_dispatch|release)['"]|github\.ref\s*==\s*['"]refs\/(?:heads\/main|heads\/master|tags)/;

function stepLabel(c: CommandInfo): string {
  return c.name ? `"${c.name}"` : c.id;
}

/** Weakening of one matched gate command (shared by workflows, scripts, Makefile and tox). */
function compareCommand(ctx: RuleContext, kind: string, b: CommandInfo, h: CommandInfo, label: string): void {
  if (isNoop(h.run) && !isNoop(b.run)) {
    reportCommand(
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
    reportCommand(
      ctx,
      severity,
      h.line,
      what,
      'The command reports success even when the checks fail.',
      b.run,
      h.run,
      `${kind}:${b.id}:${s.id}`,
    );
    before.add(s.id);
  }
  // Without the flag, or with a negative value, ESLint accepts any number of warnings.
  const limit = (n: number | undefined) => (n === undefined || n < 0 ? Number.POSITIVE_INFINITY : n);
  const bw = maxWarnings(b.run);
  const hw = maxWarnings(h.run);
  if (limit(hw) > limit(bw)) {
    reportCommand(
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
  for (const f of strictFlagsRemoved(b.run, h.run)) {
    reportCommand(ctx, 'medium', h.line, `${label}: ${f.text} removed`, f.effect, b.run, h.run, `${kind}:${b.id}:${f.id}`);
  }
}

/** pytest options in pyproject.toml, pytest.ini, setup.cfg or tox.ini: strictness flags in `addopts`, `filterwarnings = error`. */
function pytestOptions(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  const report = (key: string, title: string, message: string, subject: string) =>
    ctx.report({
      severity: 'medium',
      confidence: 'high',
      side: h.settings.has(key) ? 'head' : 'base',
      line: (h.settings.get(key) ?? b.settings.get(key))?.line ?? 1,
      title,
      message,
      evidence: settingEvidence(ctx.change, 'pytest', key),
      subject: `pytest:${subject}`,
    });
  const addopts = (g: GateFacts) => ` ${String(g.settings.get('addopts')?.value ?? '')}`;
  for (const f of strictFlagsRemoved(addopts(b), addopts(h))) {
    report('addopts', `pytest addopts: ${f.text} removed`, f.effect, `addopts:${f.id}`);
  }
  // An `error` entry turns warnings (of every category, or of the one named after it) into test failures.
  const headFilters = new Set(asStrings(h.settings.get('filterwarnings')?.value));
  for (const entry of asStrings(b.settings.get('filterwarnings')?.value)) {
    if (/^error(?::|$)/.test(entry) && !headFilters.has(entry)) {
      report(
        'filterwarnings',
        `pytest filterwarnings: "${entry}" removed`,
        'Warnings no longer fail the tests.',
        `filterwarnings:${entry}`,
      );
    }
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
      reportCommand(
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
        reportCommand(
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
        reportCommand(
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
        reportCommand(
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
      reportCommand(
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
        reportCommand(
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
      reportCommand(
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
      reportCommand(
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
    'A CI job or step, package.json script, Makefile target or tox env that ran checks was removed, disabled, made to always pass or run without a strictness flag (such as `-race`, `--strict-markers` or pytest warnings as errors).',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: {
    roles: ['gate-config'],
    gateKinds: ['github-actions', 'package-json', 'makefile', 'tox', 'pytest'],
    statuses: ['modified', 'renamed'],
  },
  agentHint: 'Restore the CI step or script so that it runs the checks and can fail.',
  check(ctx) {
    const gha = ctx.gate('github-actions');
    if (gha.base && gha.head) workflows(ctx, gha.base, gha.head);
    const pytest = ctx.gate('pytest');
    if (pytest.base && pytest.head) pytestOptions(ctx, pytest.base, pytest.head);
    for (const kind of ['package-json', 'makefile', 'tox'] as const) {
      const g = ctx.gate(kind);
      if (g.base && g.head) commandLists(ctx, kind, g.base, g.head);
    }
  },
};
