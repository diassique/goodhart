import type { Finding, Report } from '../types.ts';
import { falsePositiveUrl } from '../version.ts';
import { countsLine } from './common.ts';

export interface MarkdownOptions {
  /** e.g. https://github.com/o/r/blob/<sha>; links become `<linkBase>/<file>#L<line>`. */
  linkBase?: string;
  maxLength?: number;
  /** The GitHub Action accepts `/goodhart allow` from reviewers; say so in the footer. */
  approvals?: boolean;
}

export const MARKDOWN_MARKER = '<!-- goodhart:report v1 -->';
const ICON: Record<Finding['severity'], string> = { high: '🔴', medium: '🟠', low: '⚪' };
const DOCS = 'https://github.com/diassique/goodhart#readme';

function esc(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function where(f: Finding, linkBase: string | undefined): string {
  const label = f.line !== undefined ? `${f.file}:${f.line}` : f.file;
  if (!linkBase || f.side === 'base') return `\`${esc(label)}\``;
  return `[${esc(label)}](${linkBase}/${encodeURI(f.file)}${f.line !== undefined ? `#L${f.line}` : ''})`;
}

function details(f: Finding): string {
  const parts = [`**\`${f.ruleId}\`** — ${f.line !== undefined ? `${f.file}:${f.line}` : f.file}`, '', esc(f.title)];
  if (f.message) parts.push('', f.message);
  if (f.evidence?.before !== undefined || f.evidence?.after !== undefined) {
    const lines: string[] = [];
    for (const l of f.evidence?.before?.split('\n') ?? []) lines.push(`- ${l}`);
    for (const l of f.evidence?.after?.split('\n') ?? []) lines.push(`+ ${l}`);
    parts.push('', '```diff', ...lines.map((l) => l.replace(/```/g, "'''")), '```');
  }
  parts.push('', `<sub>Not a weakening? [Report a false positive](${falsePositiveUrl(f.ruleId)})</sub>`);
  return parts.join('\n');
}

/** PR comment / step summary. */
export function formatMarkdown(r: Report, opts: MarkdownOptions = {}): string {
  const maxLength = opts.maxLength ?? 60_000;
  const head = [MARKDOWN_MARKER];
  if (r.findings.length === 0) {
    head.push(`### Goodhart · ✅ No weakened gates (${r.summary.grade}, ${r.summary.score}/100)`);
    head.push('', `${countsLine(r)} — compared \`${r.range.base}…${r.range.head}\``);
  } else {
    head.push(`### Goodhart · Gate integrity **${r.summary.grade}** (${r.summary.score}/100)`);
    head.push('', `${countsLine(r)} — compared \`${r.range.base}…${r.range.head}\``);
    head.push('', '| | Rule | Where | What changed |', '|---|---|---|---|');
    for (const f of r.findings) head.push(`| ${ICON[f.severity]} | \`${f.ruleId}\` | ${where(f, opts.linkBase)} | ${esc(f.title)} |`);
  }
  const footer = [
    '',
    `<sub>Goodhart runs locally in CI — no LLM, no code leaves the runner. Intended change? Add \`goodhart-allow <rule-id>: <reason>\`${opts.approvals ? ', or a reviewer comments `/goodhart allow <rule-id> — <reason>` and re-runs the job' : ''}. [Docs](${DOCS})</sub>`,
  ];
  const allowed: string[] = [];
  if (r.allowedFindings.length > 0) {
    allowed.push('', `<details><summary>Allowed (justified) — ${r.allowedFindings.length}</summary>`, '');
    for (const f of r.allowedFindings) allowed.push(`- \`${f.ruleId}\` ${esc(f.subject ?? f.file)} — "${esc(f.allowed?.reason ?? '')}"`);
    allowed.push('', '</details>');
  }
  const fixed = head.join('\n').length + footer.join('\n').length + allowed.join('\n').length + 200;
  const detailBlocks: string[] = [];
  let used = fixed;
  let omitted = 0;
  for (const f of r.findings) {
    const block = details(f);
    if (used + block.length + 2 > maxLength) {
      omitted++;
      continue;
    }
    detailBlocks.push(block);
    used += block.length + 2;
  }
  const body: string[] = [...head];
  const more = omitted > 0 ? `… ${omitted} more finding${omitted === 1 ? '' : 's'}, see the workflow summary` : undefined;
  if (detailBlocks.length > 0) {
    body.push('', '<details><summary>Details</summary>', '', detailBlocks.join('\n\n---\n\n'));
    if (more) body.push('', more);
    body.push('', '</details>');
  } else if (more) {
    // Not even one detail block fits: still say that details were left out.
    body.push('', more);
  }
  body.push(...allowed, ...footer);
  return `${body.join('\n')}\n`;
}
