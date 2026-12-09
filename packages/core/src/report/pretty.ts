import pc from 'picocolors';
import type { Finding, Report } from '../types.ts';
import { falsePositiveUrl } from '../version.ts';
import { allowHint, countsLine, firstSentence, location, seconds } from './common.ts';

export interface PrettyOptions {
  color?: boolean;
  width?: number;
  quiet?: boolean;
  showAllowed?: boolean;
  maxFindings?: number;
}

const BADGE: Record<Finding['severity'], string> = { high: 'HIGH', medium: 'MED', low: 'LOW' };
const ID_WIDTH = 36;

function truncate(text: string, width: number): string {
  if (width <= 1) return text;
  return text.length > width ? `${text.slice(0, Math.max(1, width - 1))}…` : text;
}

/** Human-readable terminal report. */
export function formatPretty(r: Report, opts: PrettyOptions = {}): string {
  const c = pc.createColors(opts.color ?? false);
  const width = Math.max(40, opts.width ?? 100);
  const gradeColor = r.summary.grade === 'A' ? c.green : r.summary.grade === 'B' || r.summary.grade === 'C' ? c.yellow : c.red;
  const summary = ` Gate integrity  ${gradeColor(c.bold(r.summary.grade))}  (${r.summary.score}/100)   ${countsLine(r)}`;
  if (opts.quiet) return `${summary.trimStart()}\n`;

  const out: string[] = [];
  const files = r.summary.filesChanged;
  out.push(
    `${c.bold(`goodhart ${r.tool.version}`)}  ·  ${r.range.base}…${r.range.head}  ·  ${files} file${files === 1 ? '' : 's'}  ·  ${seconds(r.summary.durationMs)}`,
  );
  out.push('');
  const badge = (f: Finding) => {
    const text = ` ${BADGE[f.severity].padEnd(4)} `;
    return f.severity === 'high' ? c.bgRed(c.white(c.bold(text))) : f.severity === 'medium' ? c.bgYellow(c.black(text)) : c.inverse(text);
  };
  const indent = '       ';
  const body = width - indent.length;
  const max = opts.maxFindings ?? Number.POSITIVE_INFINITY;
  const list = r.findings.slice(0, max);
  for (const f of list) {
    const loc = location(f);
    if (width < 100) {
      out.push(`${badge(f)} ${f.ruleId}`);
      out.push(`${indent}${c.dim(loc)}`);
    } else {
      out.push(`${badge(f)} ${f.ruleId.padEnd(ID_WIDTH)} ${c.dim(loc)}`);
    }
    out.push(`${indent}${truncate(f.title, body)}`);
    if (f.evidence?.before !== undefined && f.evidence.after !== undefined) {
      for (const l of f.evidence.before.split('\n').slice(0, 3)) out.push(`${indent}${c.red(truncate(`- ${l}`, body))}`);
      for (const l of f.evidence.after.split('\n').slice(0, 3)) out.push(`${indent}${c.green(truncate(`+ ${l}`, body))}`);
    }
    if (f.related && f.related.length > 0 && f.message) out.push(`${indent}${c.dim(truncate(firstSentence(f.message), body))}`);
    if (f.allowRejected) out.push(`${indent}${c.yellow(`goodhart-allow ignored: ${f.allowRejected}`)}`);
    out.push('');
  }
  if (r.findings.length > list.length) {
    out.push(
      ` … ${r.findings.length - list.length} more finding${r.findings.length - list.length === 1 ? '' : 's'} (use --format json for the full list)`,
    );
    out.push('');
  }
  if (opts.showAllowed && r.allowedFindings.length > 0) {
    for (const f of r.allowedFindings) {
      out.push(`${c.inverse(' OK   ')} ${f.ruleId.padEnd(ID_WIDTH)} ${c.dim(location(f))}`);
      out.push(`${indent}${truncate(f.title, body)}`);
      out.push(`${indent}${c.dim(truncate(`allowed: ${f.allowed?.reason ?? ''}`, body))}`);
      out.push('');
    }
  }
  if (r.findings.length === 0) {
    out.push(r.summary.filesChanged === 0 ? ' No changes to analyze.' : ' No weakened gates found.');
    out.push('');
  }
  out.push(summary);
  if (r.hiddenCount > 0)
    out.push(c.dim(` ${r.hiddenCount} low-confidence finding${r.hiddenCount === 1 ? '' : 's'} hidden (--min-confidence low to show)`));
  const first = r.findings[0];
  if (first) {
    out.push('');
    out.push(` Intended change? Add on the line above:  ${allowHint(first)}`);
    out.push(` Docs: goodhart explain ${first.ruleId}`);
    out.push(c.dim(` Not a weakening? Report it: ${falsePositiveUrl(first.ruleId)}`));
  }
  if (r.warnings.length > 0) {
    out.push('');
    for (const w of r.warnings.slice(0, 3)) out.push(c.dim(` warning: ${w.message}${w.file ? ` (${w.file})` : ''}`));
    if (r.warnings.length > 3) out.push(c.dim(` … ${r.warnings.length - 3} more warnings (--format json)`));
  }
  return `${out.join('\n')}\n`;
}
