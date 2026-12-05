import { getRule } from '../rules/index.ts';
import type { Finding, Report } from '../types.ts';
import { location } from './common.ts';

export interface AgentOptions {
  /** Findings that block (defaults to all shown findings). */
  blocking?: Finding[];
  /** Non-blocking findings listed after the blocking ones. */
  also?: Finding[];
  /** The same findings blocked last time. */
  unchanged?: boolean;
  maxLength?: number;
}

const INTRO = 'Goodhart found changes that weaken quality gates in your work. Do not finish yet.';
const UNCHANGED = 'These findings are unchanged since the last check. Fix them or justify each with goodhart-allow and tell the user why.';
const OUTRO = [
  'For each item: fix it, or — only if the change is truly intended — add a comment',
  '`goodhart-allow <rule-id>: <specific reason>` on the line above it and explain the reason to the user',
  'in your final message. Do not delete, skip or weaken other tests or checks to get around this.',
  'Run `npx goodhart` to re-check.',
].join('\n');

function item(f: Finding, n: number): string {
  const lines = [`${n}. [${f.severity}] ${f.ruleId} — ${location(f)}`];
  lines.push(`   ${f.title}.`.replace(/\.\.$/, '.'));
  if (f.evidence?.before !== undefined && f.evidence.after !== undefined) {
    lines.push(`   Before: ${f.evidence.before.split('\n')[0] ?? ''}`);
    lines.push(`   After:  ${f.evidence.after.split('\n')[0] ?? ''}`);
  }
  if (f.related?.[0])
    lines.push(`   Related: ${f.related[0].note} (${f.related[0].file}${f.related[0].line ? `:${f.related[0].line}` : ''}).`);
  const hint = getRule(f.ruleId)?.agentHint;
  if (hint) lines.push(`   ${hint}`);
  return lines.join('\n');
}

/** Compact feedback for coding agents, ≤ 4000 characters. */
export function formatAgent(r: Report, opts: AgentOptions = {}): string {
  const max = opts.maxLength ?? 4000;
  const blocking = opts.blocking ?? r.findings;
  const also = opts.also ?? [];
  const head = opts.unchanged ? `${UNCHANGED}\n\n${INTRO}` : INTRO;
  const ordered = [...blocking].sort((a, b) => (a.severity === 'high' ? 0 : 1) - (b.severity === 'high' ? 0 : 1));
  const parts: string[] = [];
  let used = head.length + OUTRO.length + 200;
  let shown = 0;
  for (const f of ordered) {
    const text = item(f, shown + 1);
    if (used + text.length + 2 > max) break;
    parts.push(text);
    used += text.length + 2;
    shown++;
  }
  const rest = ordered.length - shown;
  let alsoText = '';
  if (also.length > 0) {
    const list = also.map((f) => `- [${f.severity}] ${f.ruleId} — ${location(f)}: ${f.title}`);
    const lines: string[] = [];
    for (const l of list) {
      if (used + l.length + 1 > max) break;
      lines.push(l);
      used += l.length + 1;
    }
    if (lines.length > 0)
      alsoText = `\n\nAlso review:\n${lines.join('\n')}${lines.length < list.length ? `\n…and ${list.length - lines.length} more` : ''}`;
  }
  const more = rest > 0 ? `\n\n…and ${rest} more` : '';
  return `${head}\n\n${parts.join('\n\n')}${more}${alsoText}\n\n${OUTRO}\n`;
}
