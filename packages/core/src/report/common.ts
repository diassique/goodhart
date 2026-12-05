import type { Finding, Report } from '../types.ts';

export function location(f: Pick<Finding, 'file' | 'line' | 'side'>): string {
  return f.line !== undefined && f.side === 'head' ? `${f.file}:${f.line}` : f.line !== undefined ? `${f.file}:${f.line} (before)` : f.file;
}

export function countsLine(r: Report): string {
  const c = r.summary.counts;
  return `${c.high} high · ${c.medium} medium · ${c.low} low · ${r.summary.allowed} allowed`;
}

/** Comment syntax for the allow hint in a given file. */
export function commentPrefix(file: string): string {
  if (
    /\.(?:py|ya?ml|toml|cfg|ini|sh)$|(?:^|\/)(?:Makefile|makefile|GNUmakefile|\.env[^/]*|\.flake8|\.coveragerc|\.pylintrc|pylintrc|\.husky\/[^/]+)$/.test(
      file,
    )
  )
    return '#';
  return '//';
}

export function allowHint(f: Finding): string {
  if (f.ruleId === 'tests/test-deleted')
    return `${commentPrefix(f.file)} goodhart-allow tests/test-deleted ${f.subject?.split('::').pop() ?? '<test>'}: <reason>`;
  return `${commentPrefix(f.file)} goodhart-allow ${f.ruleId}: <reason>`;
}

export function firstSentence(text: string): string {
  const m = /^(.+?[.!?])(?:\s|$)/.exec(text);
  return m?.[1] ?? text;
}

export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}
