import type { Report } from '../types.ts';

/** JSON report. `deterministic` zeroes durationMs. */
export function formatJson(r: Report, opts: { deterministic?: boolean } = {}): string {
  const out = opts.deterministic ? { ...r, summary: { ...r.summary, durationMs: 0 } } : r;
  return `${JSON.stringify(out, null, 2)}\n`;
}
