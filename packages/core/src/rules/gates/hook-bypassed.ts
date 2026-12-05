import { isGatePurpose, splitCommand } from '../../configs/commands.ts';
import type { CommandInfo, GateFacts, Rule, RuleContext, Severity } from '../../types.ts';
import { matchCommands } from './ci-weakened.ts';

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
  ctx.report({
    severity,
    confidence: 'high',
    side: after !== undefined || before === undefined ? 'head' : 'base',
    line,
    title,
    message,
    evidence,
    subject,
  });
}

function preCommit(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  const bc = b.commands ?? [];
  const hc = h.commands ?? [];
  const headRepos = new Set(hc.map((c) => c.group));
  const reportedRepos = new Set<string>();
  for (const [base, head] of matchCommands(
    bc.filter((c) => isGatePurpose(c.purpose)),
    hc,
  )) {
    if (!head) {
      const repo = base.group ?? '';
      if (!headRepos.has(repo) && bc.filter((c) => c.group === repo).length > 1) {
        if (reportedRepos.has(repo)) continue;
        reportedRepos.add(repo);
        report(
          ctx,
          'medium',
          base.line,
          `Pre-commit repo removed: ${repo}`,
          'All hooks from this repo no longer run before commits.',
          repo,
          undefined,
          `pre-commit:${repo}:removed`,
        );
        continue;
      }
      report(
        ctx,
        'medium',
        base.line,
        `Pre-commit hook removed: ${base.name ?? base.id}`,
        'This hook no longer runs before commits.',
        base.run,
        undefined,
        `pre-commit:${base.id}:removed`,
      );
      continue;
    }
    const bs = base.with?.stages ?? '';
    const hs = head.with?.stages ?? '';
    if (hs !== bs && /^manual$/.test(hs)) {
      report(
        ctx,
        'medium',
        head.line,
        `Pre-commit hook ${base.name} moved to the manual stage`,
        'The hook now runs only when invoked explicitly.',
        undefined,
        `stages: [${hs}]`,
        `pre-commit:${base.id}:stages`,
      );
    }
    const be = base.with?.exclude ?? '';
    const he = head.with?.exclude ?? '';
    if (he !== '' && he !== be) {
      report(
        ctx,
        'medium',
        head.line,
        `Pre-commit hook ${base.name}: exclude changed`,
        'More files may be skipped by this hook.',
        be ? `exclude: ${be}` : undefined,
        `exclude: ${he}`,
        `pre-commit:${base.id}:exclude`,
      );
    }
  }
}

/** Runners that lint staged files; in a git hook they are the check even though their own command is opaque. */
const STAGED_RUNNER = /\b(?:lint-staged|nano-staged)\b/;

function husky(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  const label = ctx.change.path;
  if (b.settings.get('exits-early')?.value !== true && h.settings.get('exits-early')?.value === true) {
    report(
      ctx,
      'medium',
      h.settings.get('exits-early')?.line ?? 1,
      `Git hook ${label} now exits before running checks`,
      'The hook exits immediately, so its checks never run.',
      undefined,
      'exit 0',
      `husky:${label}:exit`,
    );
    return;
  }
  const gate = (f: GateFacts) => (f.commands ?? []).filter((c) => isGatePurpose(c.purpose) || STAGED_RUNNER.test(c.run));
  const bg = gate(b);
  const hg = gate(h);
  if (hg.length < bg.length) {
    const headRuns = new Set(hg.map((c) => c.run));
    const lost = bg.filter((c) => !headRuns.has(c.run));
    report(
      ctx,
      'medium',
      lost[0]?.line ?? 1,
      `Git hook ${label}: checks removed (${lost.map((c) => c.run).join('; ')})`,
      'These checks no longer run in this git hook.',
      lost.map((c) => c.run).join('\n'),
      undefined,
      `husky:${label}:removed`,
    );
  }
}

function lefthook(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  for (const [k, s] of h.settings) {
    // Only an unconditional skip; `skip: [merge, rebase]` or `skip: [{ ref: main }]` still runs on normal commits.
    if (k.endsWith('.skip') && String(s.value) === 'true' && String(b.settings.get(k)?.value) !== 'true') {
      report(
        ctx,
        'medium',
        s.line,
        `Lefthook ${k.replace(/\.skip$/, '')} hook skipped`,
        'The whole hook no longer runs.',
        undefined,
        `skip: ${JSON.stringify(s.value)}`,
        `lefthook:${k}`,
      );
    }
  }
  for (const [base, head] of matchCommands(
    (b.commands ?? []).filter((c) => isGatePurpose(c.purpose)),
    h.commands ?? [],
  )) {
    if (!head) {
      report(
        ctx,
        'medium',
        base.line,
        `Lefthook command removed: ${base.id}`,
        'This check no longer runs in the git hook.',
        base.run,
        undefined,
        `lefthook:${base.id}:removed`,
      );
      continue;
    }
    if (head.with?.skip === 'true' && base.with?.skip !== 'true') {
      report(
        ctx,
        'medium',
        head.line,
        `Lefthook command skipped: ${base.id}`,
        'This check no longer runs in the git hook.',
        undefined,
        `skip: ${head.with.skip}`,
        `lefthook:${base.id}:skip`,
      );
    }
    if ((head.with?.exclude ?? '') !== (base.with?.exclude ?? '') && head.with?.exclude) {
      report(
        ctx,
        'medium',
        head.line,
        `Lefthook command ${base.id}: exclude changed`,
        'More files may be skipped by this check.',
        undefined,
        `exclude: ${head.with.exclude}`,
        `lefthook:${base.id}:exclude`,
      );
    }
  }
}

const NO_VERIFY = /--no-verify\b|\bgit\s+commit\b[^|;&\n]*\s-n\b/;
const HOOKS_PATH = /git\s+config\s+(?:--\w+\s+)*core\.hooksPath\b/;

function noVerify(ctx: RuleContext, kind: GateFacts['kind'], b: GateFacts | undefined, h: GateFacts): void {
  // Match by name / command / id rather than position, so inserting a CI step does not shift the comparison.
  const baseRuns = new Map<CommandInfo, string>();
  for (const [bc, hc] of matchCommands(b?.commands ?? [], h.commands ?? [])) if (hc) baseRuns.set(hc, bc.run);
  for (const c of h.commands ?? []) {
    const before = baseRuns.get(c) ?? '';
    const sub = splitCommand(c.run);
    if (sub.some((s) => NO_VERIFY.test(s)) && !NO_VERIFY.test(before)) {
      report(
        ctx,
        'medium',
        c.line,
        `Git hooks bypassed with --no-verify in ${c.name ?? c.id}`,
        'Commits or pushes made by this command skip the git hooks.',
        before || undefined,
        c.run,
        `${kind}:${c.id}:no-verify`,
      );
    }
    if (HOOKS_PATH.test(c.run) && !HOOKS_PATH.test(before) && kind === 'package-json' && !/husky/.test(c.run)) {
      report(
        ctx,
        'medium',
        c.line,
        `core.hooksPath changed in ${c.name ?? c.id}`,
        'Changing the hooks path can disable the configured git hooks.',
        before || undefined,
        c.run,
        `${kind}:${c.id}:hooks-path`,
      );
    }
  }
}

export const hookBypassed: Rule = {
  id: 'gates/hook-bypassed',
  category: 'gates',
  title: 'Git hook bypassed',
  description: 'A pre-commit, Husky or Lefthook check was removed or skipped, or `--no-verify` was added to a script or CI command.',
  defaultSeverity: 'medium',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: {
    roles: ['gate-config'],
    gateKinds: ['pre-commit', 'husky', 'lefthook', 'package-json', 'makefile', 'github-actions'],
    statuses: ['modified', 'renamed'],
  },
  agentHint: 'Restore the git hook check and fix what it reports; do not bypass hooks.',
  check(ctx) {
    const pc = ctx.gate('pre-commit');
    if (pc.base && pc.head) preCommit(ctx, pc.base, pc.head);
    const hu = ctx.gate('husky');
    if (hu.base && hu.head) husky(ctx, hu.base, hu.head);
    const lh = ctx.gate('lefthook');
    if (lh.base && lh.head) lefthook(ctx, lh.base, lh.head);
    for (const kind of ['package-json', 'makefile', 'github-actions'] as const) {
      const g = ctx.gate(kind);
      if (g.head) noVerify(ctx, kind, g.base, g.head);
    }
  },
};

export type { CommandInfo };
