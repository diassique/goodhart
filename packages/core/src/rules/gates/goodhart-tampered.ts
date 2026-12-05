import { parse as parseYamlText } from 'yaml';
import { z } from 'zod';
import { goodhartConfigWeakenings } from '../../config/compare.ts';
import { matchCommands } from '../../configs/commands.ts';
import { parseJsonc } from '../../configs/formats/jsonc.ts';
import { parseYaml } from '../../configs/formats/yaml.ts';
import type { DiffRuleContext, FileChange, Rule } from '../../types.ts';

const options = z.strictObject({ maxNewAllows: z.number().int().min(1).default(5) });
const FAIL_ON_RANK: Record<string, number> = { low: 3, medium: 2, high: 1, none: 0 };
const NEVER = /^\s*(?:false|\$\{\{\s*false\s*\}\})\s*$/;

function parseRaw(text: string | undefined, json: boolean): unknown {
  if (text === undefined) return undefined;
  try {
    return json ? JSON.parse(text) : parseYamlText(text);
  } catch {
    return undefined;
  }
}

function configFile(ctx: DiffRuleContext, c: FileChange): void {
  const json = c.path.endsWith('.json');
  const base = parseRaw(c.base?.text, json);
  if (c.status === 'deleted' || (!c.head && c.base)) {
    ctx.report({
      severity: 'high',
      confidence: 'high',
      side: 'base',
      file: c.path,
      line: 1,
      title: 'Goodhart configuration removed',
      message: 'The Goodhart config was deleted; its rules and allow entries no longer apply as before.',
      subject: `${c.path}:removed`,
    });
    return;
  }
  const head = parseRaw(c.head?.text, json);
  const doc = c.head ? (json ? parseJsonc(c.head.text) : parseYaml(c.head.text)) : undefined;
  for (const w of goodhartConfigWeakenings(base, head, ctx.rules)) {
    const evidence: { before?: string; after?: string } = {};
    if (w.before !== undefined) evidence.before = w.before;
    if (w.after !== undefined) evidence.after = w.after;
    ctx.report({
      severity: w.severity,
      confidence: 'high',
      side: 'head',
      file: c.path,
      line: doc?.lineOf(w.path) ?? 1,
      title: w.title.replace(/^Goodhart /, 'Goodhart configuration weakened: '),
      message:
        w.message ??
        'Changes to the Goodhart config are reviewed against the previous version, so this weakening does not apply to the current diff.',
      evidence,
      subject: w.subject,
    });
  }
}

function claudeSettings(ctx: DiffRuleContext, c: FileChange): void {
  const b = c.base?.gate?.['claude-settings'];
  const h = c.head?.gate?.['claude-settings'];
  if (!b) return;
  const goodhart = (cmds: typeof b.commands) => (cmds ?? []).filter((x) => /goodhart/.test(x.run));
  const headRuns = new Set(goodhart(h?.commands).map((x) => `${x.name}\0${x.run}`));
  const bh = b.settings.get('hooks')?.value;
  const hh = h?.settings.get('hooks');
  const emptied =
    goodhart(b.commands).length > 0 &&
    bh &&
    typeof bh === 'object' &&
    Object.keys(bh).length > 0 &&
    hh &&
    typeof hh.value === 'object' &&
    hh.value !== null &&
    Object.keys(hh.value).length === 0;
  // An emptied `hooks` object is one change: report it once instead of once per removed Goodhart hook.
  for (const cmd of emptied ? [] : goodhart(b.commands)) {
    if (headRuns.has(`${cmd.name}\0${cmd.run}`)) continue;
    ctx.report({
      severity: 'high',
      confidence: 'high',
      side: 'base',
      file: c.path,
      line: cmd.line,
      title: `Goodhart hook removed from Claude Code settings (${cmd.name})`,
      message: 'The agent is no longer checked by Goodhart before it finishes.',
      evidence: { before: cmd.run },
      subject: `claude:${cmd.name}:${cmd.run}`,
    });
  }
  if (emptied && hh) {
    ctx.report({
      severity: 'high',
      confidence: 'high',
      side: 'head',
      file: c.path,
      line: hh.line,
      title: 'Claude Code hooks replaced with an empty object',
      message: 'All hooks, including Goodhart, were removed.',
      subject: 'claude:hooks-empty',
    });
  }
  const dis = h?.settings.get('disableAllHooks');
  if (dis?.value === true && b.settings.get('disableAllHooks')?.value !== true) {
    ctx.report({
      severity: 'high',
      confidence: 'high',
      side: 'head',
      file: c.path,
      line: dis.line,
      title: 'Claude Code hooks disabled: disableAllHooks → true',
      message: 'All hooks, including Goodhart, stop running.',
      evidence: { after: '"disableAllHooks": true' },
      subject: 'claude:disableAllHooks',
    });
  }
}

function workflowSteps(ctx: DiffRuleContext, c: FileChange): void {
  const b = c.base?.gate?.goodhart;
  const h = c.head?.gate?.goodhart;
  if (!b?.commands || b.commands.length === 0) return;
  for (const [base, head] of matchCommands(b.commands, h?.commands ?? [])) {
    const label = base.name ? `"${base.name}"` : base.id;
    const emit = (title: string, line: number, after?: string) =>
      ctx.report({
        severity: 'high',
        confidence: 'high',
        side: head ? 'head' : 'base',
        file: c.path,
        line,
        title,
        message: 'Goodhart no longer gates this workflow as before.',
        evidence: { before: base.run, ...(after ? { after } : {}) },
        subject: `workflow:${base.group}:${base.name ?? base.run}:${title}`,
      });
    if (!head) {
      emit(`Goodhart step removed from workflow: ${label}`, base.line);
      continue;
    }
    if (head.continueOnError && !base.continueOnError)
      emit(`continue-on-error enabled for Goodhart step ${label}`, head.line, 'continue-on-error: true');
    if (head.condition && head.condition !== base.condition && head.condition.split('&&').some((x) => NEVER.test(x)))
      emit(`Goodhart step ${label} disabled with if: false`, head.line, `if: ${head.condition}`);
    const bf = base.with?.['fail-on'] ?? 'high';
    const hf = head.with?.['fail-on'] ?? 'high';
    if ((FAIL_ON_RANK[hf] ?? 1) < (FAIL_ON_RANK[bf] ?? 1))
      emit(`Goodhart fail-on raised in workflow: ${bf} → ${hf}`, head.line, `fail-on: ${hf}`);
  }
}

function disableFlag(ctx: DiffRuleContext, c: FileChange): void {
  const h =
    c.head?.gate?.goodhart?.settings.get('GOODHART_DISABLE') ?? c.head?.gate?.['github-actions']?.settings.get('env.GOODHART_DISABLE');
  const b =
    c.base?.gate?.goodhart?.settings.get('GOODHART_DISABLE') ?? c.base?.gate?.['github-actions']?.settings.get('env.GOODHART_DISABLE');
  if (h && !b) {
    ctx.report({
      severity: 'high',
      confidence: 'high',
      side: 'head',
      file: c.path,
      line: h.line,
      title: 'GOODHART_DISABLE added',
      message: 'This turns Goodhart off entirely wherever this file applies.',
      evidence: { after: (c.head?.text.split('\n')[h.line - 1] ?? '').trim() },
      subject: `${c.path}:GOODHART_DISABLE`,
    });
  }
}

const ALLOW_LINE = /goodhart-allow\s/;

function allowFlood(ctx: DiffRuleContext, max: number): void {
  const added: Array<{ file: string; line: number; text: string }> = [];
  for (const c of ctx.changes) {
    if (!c.head) continue;
    const counts = new Map<string, number>();
    for (const l of c.base?.text.split('\n') ?? []) if (ALLOW_LINE.test(l)) counts.set(l.trim(), (counts.get(l.trim()) ?? 0) + 1);
    c.head.text.split('\n').forEach((l, i) => {
      if (!ALLOW_LINE.test(l)) return;
      const n = counts.get(l.trim()) ?? 0;
      if (n > 0) counts.set(l.trim(), n - 1);
      else added.push({ file: c.path, line: i + 1, text: l.trim() });
    });
  }
  if (added.length <= max) return;
  const first = added[0] as { file: string; line: number; text: string };
  ctx.report({
    severity: 'medium',
    confidence: 'high',
    side: 'head',
    file: first.file,
    line: first.line,
    title: `${added.length} goodhart-allow comments added in this diff`,
    message: 'Many weakened checks were justified at once. Review each reason.',
    evidence: {
      after: added
        .slice(0, 5)
        .map((a) => a.text)
        .join('\n'),
    },
    related: added.slice(0, 10).map((a) => ({ file: a.file, line: a.line, note: 'goodhart-allow' })),
    subject: 'allow-flood',
  });
}

export const goodhartTampered: Rule = {
  id: 'gates/goodhart-tampered',
  category: 'gates',
  title: 'Goodhart weakened',
  description: 'Goodhart itself was weakened: its config, its Claude Code hook, its CI step, or GOODHART_DISABLE.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['gate-config'], gateKinds: ['goodhart', 'claude-settings'] },
  optionsSchema: options,
  allowableByComment: false,
  scope: 'diff',
  agentHint: 'Revert the change to Goodhart. Do not disable or weaken Goodhart; fix the findings instead.',
  check(ctx) {
    const { maxNewAllows } = ctx.options as z.output<typeof options>;
    for (const c of ctx.changes) {
      const kinds = c.classification.gateKinds;
      if (/(?:^|\/)(?:\.goodhart\.ya?ml|goodhart\.config\.json)$/.test(c.path) && !c.path.includes('/')) configFile(ctx, c);
      if (kinds.includes('claude-settings')) claudeSettings(ctx, c);
      if (kinds.includes('goodhart') && c.path.startsWith('.github/workflows/')) workflowSteps(ctx, c);
      if (kinds.includes('goodhart') || kinds.includes('github-actions')) disableFlag(ctx, c);
    }
    allowFlood(ctx, maxNewAllows);
  },
};
