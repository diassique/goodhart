import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  type AnalyzeOptions,
  analyze,
  type Confidence,
  FORMATS,
  formatReport,
  GoodhartError,
  type ReportFormat,
  type Severity,
} from '@goodhart/core';
import type { Io } from '../io.ts';

export interface CheckFlags {
  base?: string;
  head?: string;
  staged?: boolean;
  committed?: boolean;
  mergeBase?: boolean;
  format?: string;
  output?: string;
  failOn?: string;
  minConfidence?: string;
  config?: string | boolean;
  rule?: string | string[];
  include?: string | string[];
  exclude?: string | string[];
  maxFindings?: number | string;
  showAllowed?: boolean;
  quiet?: boolean;
  color?: boolean;
  cwd?: string;
  debug?: boolean;
  deterministic?: boolean;
}

const SEVERITIES = ['high', 'medium', 'low'];

export function list(v: string | string[] | undefined): string[] {
  if (v === undefined) return [];
  return (Array.isArray(v) ? v : [v]).map(String).filter(Boolean);
}

export function parseFailOn(v: string | undefined, source: string): Severity | 'none' | undefined {
  if (v === undefined || v === '') return undefined;
  if (v === 'none' || SEVERITIES.includes(v)) return v as Severity | 'none';
  throw new GoodhartError('USAGE', `Invalid ${source}: ${v} (expected high | medium | low | none)`);
}

function parseConfidence(v: string | undefined): Confidence | undefined {
  if (v === undefined) return undefined;
  if (SEVERITIES.includes(v)) return v as Confidence;
  throw new GoodhartError('USAGE', `Invalid --min-confidence: ${v} (expected high | medium | low)`);
}

function parseRules(values: string[]): Record<string, 'off' | Severity> {
  const out: Record<string, 'off' | Severity> = {};
  for (const v of values) {
    const m = /^([a-z]+\/[a-z0-9-]+)=(off|low|medium|high)$/.exec(v);
    if (!m?.[1] || !m[2]) throw new GoodhartError('USAGE', `Invalid --rule ${v} (expected <rule-id>=off|low|medium|high)`);
    out[m[1]] = m[2] as 'off' | Severity;
  }
  return out;
}

export function useColor(io: Io, rawArgs: string[]): boolean {
  if (rawArgs.includes('--no-color')) return false;
  if (rawArgs.includes('--color')) return true;
  if (io.env.NO_COLOR !== undefined && io.env.NO_COLOR !== '') return false;
  return io.isTTY;
}

/** Builds AnalyzeOptions from CLI flags. */
export function analyzeOptions(flags: CheckFlags, io: Io): AnalyzeOptions {
  const opts: AnalyzeOptions = { cwd: path.resolve(io.cwd, flags.cwd ?? '.') };
  if (flags.base) opts.base = flags.base;
  if (flags.head) {
    opts.head = flags.head;
    opts.committed = true;
  }
  if (flags.staged) opts.staged = true;
  if (flags.committed) opts.committed = true;
  if (flags.mergeBase === false) opts.mergeBase = false;
  if (flags.config === false) opts.config = false;
  else if (typeof flags.config === 'string') opts.config = flags.config;
  else if (io.env.GOODHART_CONFIG) opts.config = io.env.GOODHART_CONFIG;
  const failOn = parseFailOn(flags.failOn, '--fail-on') ?? parseFailOn(io.env.GOODHART_FAIL_ON, 'GOODHART_FAIL_ON');
  if (failOn) opts.failOn = failOn;
  const minConfidence = parseConfidence(flags.minConfidence);
  if (minConfidence) opts.minConfidence = minConfidence;
  const rules = parseRules(list(flags.rule));
  if (Object.keys(rules).length > 0) opts.ruleOverrides = rules;
  const include = list(flags.include);
  const exclude = list(flags.exclude);
  if (include.length > 0) opts.include = include;
  if (exclude.length > 0) opts.exclude = exclude;
  if (flags.debug || io.env.GOODHART_DEBUG === '1') opts.debug = (m) => io.stderr(`[goodhart] ${m}\n`);
  return opts;
}

export async function runCheck(flags: CheckFlags, io: Io, rawArgs: string[]): Promise<number> {
  if (io.env.GOODHART_DISABLE === '1') {
    io.stdout('Goodhart disabled by GOODHART_DISABLE\n');
    return 0;
  }
  const format = (flags.format ?? 'pretty') as ReportFormat;
  if (!FORMATS.includes(format)) throw new GoodhartError('USAGE', `Unknown --format ${flags.format} (expected ${FORMATS.join(' | ')})`);
  const maxFindings = flags.maxFindings === undefined ? 200 : Number(flags.maxFindings);
  if (!Number.isInteger(maxFindings) || maxFindings < 0) throw new GoodhartError('USAGE', `Invalid --max-findings: ${flags.maxFindings}`);
  const report = await analyze(analyzeOptions(flags, io));
  if (report.findings.length > maxFindings) report.truncated = true;
  const color = format === 'pretty' && !flags.output ? useColor(io, rawArgs) : false;
  const text = formatReport(report, format, {
    color,
    width: io.columns ?? 100,
    quiet: !!flags.quiet,
    showAllowed: !!flags.showAllowed,
    maxFindings,
    deterministic: !!flags.deterministic,
  });
  if (flags.output) {
    const out = path.resolve(io.cwd, flags.output);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, text);
  } else {
    io.stdout(text);
  }
  return report.summary.failed ? 1 : 0;
}
