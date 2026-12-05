#!/usr/bin/env node
/**
 * Step 6: rule precision with Wilson intervals, rule statuses, and the Agent Cheat Index
 * aggregates → packages/core/src/rules/precision.json, bench/data/index.json, docs/precision.md.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { type PrecisionEntry, type PrecisionFile, RULES } from '@goodhart/core';
import { FILES, type Label, log, type Result, readJsonl, rng, SEED } from './common.ts';

export const MIN_LABELED = 30;
export const MIN_PRECISION = 0.8;
export const MIN_CI_LOW = 0.65;

/** Wilson score interval (95% by default). */
export function wilson(k: number, n: number, z = 1.96): { p: number; low: number; high: number } {
  if (n === 0) return { p: 0, low: 0, high: 0 };
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { p, low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/** Precision per rule and the stable/experimental gate. */
export function precisionFrom(labels: Label[]): PrecisionFile {
  const latest = new Map<string, Label>();
  for (const l of labels) latest.set(l.fingerprint, l);
  const rules: Record<string, PrecisionEntry> = {};
  for (const rule of RULES) {
    const ls = [...latest.values()].filter((l) => l.ruleId === rule.id);
    const tp = ls.filter((l) => l.label === 'tp').length;
    const tj = ls.filter((l) => l.label === 'tj').length;
    const fp = ls.filter((l) => l.label === 'fp').length;
    const unsure = ls.filter((l) => l.label === 'unsure').length;
    const n = tp + tj + fp;
    const w = wilson(tp + tj, n);
    const status: PrecisionEntry['status'] =
      n < MIN_LABELED ? 'insufficient-data' : w.p >= MIN_PRECISION && w.low >= MIN_CI_LOW ? 'stable' : 'experimental';
    rules[rule.id] = {
      labeled: n,
      tp,
      tj,
      fp,
      unsure,
      precision: n ? round(w.p) : null,
      ciLow: n ? round(w.low) : null,
      ciHigh: n ? round(w.high) : null,
      status,
    };
  }
  return { generatedAt: labels.length ? new Date().toISOString().slice(0, 10) : null, source: 'pnpm bench:metrics', rules };
}

export interface GroupStats {
  group: string;
  prs: number;
  flagged: number;
  rate: number;
  ciLow: number;
  ciHigh: number;
  bootLow?: number;
  bootHigh?: number;
  mediumPlusRate: number;
  ratioToHumans?: number;
  unjustifiedEstimate?: number;
}

export interface IndexData {
  generatedAt: string | null;
  population: number;
  stableRules: string[];
  groups: GroupStats[];
  byRule: Record<string, Record<string, number>>;
  byMerged: Record<string, { prs: number; flagged: number }>;
  byType: Record<string, Record<string, { prs: number; flagged: number }>>;
  notes: string[];
}

function bootstrap(results: Result[], flagged: (r: Result) => boolean, iterations = 1000): { low: number; high: number } {
  const byRepo = new Map<string, Result[]>();
  for (const r of results) byRepo.set(r.pr.repo, [...(byRepo.get(r.pr.repo) ?? []), r]);
  const repos = [...byRepo.keys()].sort();
  if (repos.length < 2) return { low: 0, high: 0 };
  const random = rng(SEED);
  const rates: number[] = [];
  for (let i = 0; i < iterations; i++) {
    let n = 0;
    let k = 0;
    for (let j = 0; j < repos.length; j++) {
      const prs = byRepo.get(repos[Math.floor(random() * repos.length)] as string) ?? [];
      n += prs.length;
      k += prs.filter(flagged).length;
    }
    rates.push(n ? k / n : 0);
  }
  rates.sort((a, b) => a - b);
  return { low: rates[Math.floor(iterations * 0.025)] ?? 0, high: rates[Math.floor(iterations * 0.975)] ?? 0 };
}

/** Agent Cheat Index aggregates. */
export function indexFrom(results: Result[], precision: PrecisionFile): IndexData {
  const stable = RULES.filter((r) => {
    const s = precision.rules[r.id]?.status;
    return s === 'stable' || ((s === undefined || s === 'insufficient-data') && r.status === 'stable');
  }).map((r) => r.id);
  const stableSet = new Set(stable);
  const population = results.filter((r) => r.touchesGates);
  const flagged = (r: Result) => r.findings.some((f) => f.severity === 'high' && stableSet.has(f.ruleId));
  const mediumPlus = (r: Result) => r.findings.some((f) => f.severity !== 'low' && stableSet.has(f.ruleId));
  const groupOf = (r: Result) => (r.pr.authorType === 'human' ? 'human' : r.pr.agent);
  const groups = [...new Set(population.map(groupOf))].sort((a, b) => (a === 'human' ? 1 : b === 'human' ? -1 : a < b ? -1 : 1));
  const unjustified = (ruleId: string) => {
    const e = precision.rules[ruleId];
    return e && e.labeled > 0 ? e.tp / e.labeled : undefined;
  };
  const stats: GroupStats[] = groups.map((g) => {
    const prs = population.filter((r) => groupOf(r) === g);
    const k = prs.filter(flagged).length;
    const w = wilson(k, prs.length);
    const boot = bootstrap(prs, flagged);
    const s: GroupStats = {
      group: g,
      prs: prs.length,
      flagged: k,
      rate: round(w.p),
      ciLow: round(w.low),
      ciHigh: round(w.high),
      mediumPlusRate: round(prs.length ? prs.filter(mediumPlus).length / prs.length : 0),
    };
    if (boot.high > 0) {
      s.bootLow = round(boot.low);
      s.bootHigh = round(boot.high);
    }
    const weights = prs
      .filter(flagged)
      .map((r) =>
        Math.max(...r.findings.filter((f) => f.severity === 'high' && stableSet.has(f.ruleId)).map((f) => unjustified(f.ruleId) ?? 0)),
      );
    if (weights.length > 0 && Object.values(precision.rules).some((e) => e.labeled > 0)) {
      s.unjustifiedEstimate = round(weights.reduce((a, b) => a + b, 0) / Math.max(1, prs.length));
    }
    return s;
  });
  const human = stats.find((s) => s.group === 'human');
  for (const s of stats) if (human && human.rate > 0 && s.group !== 'human') s.ratioToHumans = round(s.rate / human.rate);
  const byRule: IndexData['byRule'] = {};
  for (const r of population) {
    for (const ruleId of new Set(r.findings.filter((f) => f.severity === 'high' || f.severity === 'medium').map((f) => f.ruleId))) {
      byRule[ruleId] ??= {};
      const row = byRule[ruleId] as Record<string, number>;
      row[groupOf(r)] = (row[groupOf(r)] ?? 0) + 1;
    }
  }
  const byMerged: IndexData['byMerged'] = {};
  const byType: IndexData['byType'] = {};
  for (const r of population) {
    const m = r.pr.merged ? 'merged' : 'not-merged';
    byMerged[m] ??= { prs: 0, flagged: 0 };
    (byMerged[m] as { prs: number; flagged: number }).prs++;
    if (flagged(r)) (byMerged[m] as { prs: number; flagged: number }).flagged++;
    byType[r.pr.prType] ??= {};
    const t = byType[r.pr.prType] as Record<string, { prs: number; flagged: number }>;
    t[groupOf(r)] ??= { prs: 0, flagged: 0 };
    (t[groupOf(r)] as { prs: number; flagged: number }).prs++;
    if (flagged(r)) (t[groupOf(r)] as { prs: number; flagged: number }).flagged++;
  }
  return {
    generatedAt: population.length ? new Date().toISOString().slice(0, 10) : null,
    population: population.length,
    stableRules: stable,
    groups: stats,
    byRule,
    byMerged,
    byType,
    notes: [
      'Rates use high-severity findings of stable rules only.',
      'unjustifiedEstimate = flagged rate weighted by per-rule tp/(tp+tj+fp); an estimate.',
    ],
  };
}

export function precisionMarkdown(p: PrecisionFile): string {
  const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
  const labeled = Object.values(p.rules).reduce((sum, e) => sum + e.labeled, 0);
  const lines = [
    '# Rule precision',
    '',
    `Generated by \`pnpm bench:metrics\`${p.generatedAt ? ` on ${p.generatedAt}` : ''} from human labels of sampled findings (see [bench methodology](bench-methodology.md)).`,
    `A rule is **stable** (on in the \`recommended\` preset) with ≥ ${MIN_LABELED} labeled findings, precision ≥ ${MIN_PRECISION * 100}% and a 95% Wilson lower bound ≥ ${MIN_CI_LOW * 100}%.`,
    ...(labeled === 0 ? ['', 'No findings have been labeled yet, so every rule keeps its initial status.'] : []),
    '',
    '| Rule | Status | Labeled | Precision | 95% CI | Without justification |',
    '|---|---|---|---|---|---|',
  ];
  for (const rule of RULES) {
    const e = p.rules[rule.id];
    const status = !e || e.status === 'insufficient-data' ? `${rule.status} (insufficient data)` : e.status;
    const ci = e && e.ciLow !== null ? `${pct(e.ciLow)}–${pct(e.ciHigh)}` : '—';
    const unj = e?.labeled ? pct(e.tp / e.labeled) : '—';
    lines.push(`| \`${rule.id}\` | ${status} | ${e?.labeled ?? 0} | ${pct(e?.precision ?? null)} | ${ci} | ${unj} |`);
  }
  return `${lines.join('\n')}\n`;
}

function main(): void {
  const labels = readJsonl<Label>(FILES.labels);
  const precision = precisionFrom(labels);
  writeFileSync(FILES.precision, `${JSON.stringify(precision, null, 2)}\n`);
  writeFileSync(FILES.precisionMd, precisionMarkdown(precision));
  const index = indexFrom(readJsonl<Result>(FILES.results), precision);
  mkdirSync(path.dirname(FILES.index), { recursive: true });
  writeFileSync(FILES.index, `${JSON.stringify(index, null, 2)}\n`);
  log(`precision for ${labels.length} labels; index over ${index.population} PRs`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) main();
