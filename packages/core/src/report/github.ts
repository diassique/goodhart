import type { Finding, Report } from '../types.ts';

const LEVEL: Record<Finding['severity'], string> = { high: 'error', medium: 'warning', low: 'notice' };

export function escapeData(s: string): string {
  return s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

export function escapeProperty(s: string): string {
  return escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

/** GitHub workflow annotations. */
export function formatGithub(r: Report): string {
  const lines = r.findings.map((f) => {
    const props = [`file=${escapeProperty(f.file)}`];
    if (f.side === 'head' && f.line !== undefined) {
      props.push(`line=${f.line}`);
      props.push(`endLine=${f.endLine ?? f.line}`);
    }
    props.push(`title=${escapeProperty(`goodhart ${f.ruleId}`)}`);
    const msg = f.message ? `${f.title} — ${f.message}` : f.title;
    return `::${LEVEL[f.severity]} ${props.join(',')}::${escapeData(msg)}`;
  });
  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}
