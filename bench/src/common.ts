import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BENCH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = path.resolve(BENCH, '..');
export const DATA = process.env.GOODHART_BENCH_DATA ? path.resolve(process.env.GOODHART_BENCH_DATA) : path.join(BENCH, 'data');

export const FILES = {
  prs: path.join(DATA, 'prs.jsonl'),
  fetched: path.join(DATA, 'prs'),
  skipped: path.join(DATA, 'skipped.jsonl'),
  results: path.join(DATA, 'results.jsonl'),
  sample: path.join(DATA, 'sample.jsonl'),
  labels: path.join(DATA, 'labels.jsonl'),
  index: path.join(DATA, 'index.json'),
  precision: path.join(ROOT, 'packages', 'core', 'src', 'rules', 'precision.json'),
  precisionMd: path.join(ROOT, 'docs', 'precision.md'),
  site: path.join(BENCH, 'site', 'dist'),
};

/** One PR from bench/aidev/download.py. */
export interface PrMeta {
  repo: string;
  number: number;
  url: string;
  agent: string;
  authorType: 'agent' | 'human';
  createdAt: string;
  merged: boolean;
  prType: string;
}

/** A fetched PR: base/head contents of relevant files. */
export interface FetchedPr {
  pr: PrMeta;
  baseSha: string;
  headSha: string;
  /** PR touched ≥ 1 test or gate-config file (the index population). */
  touchesGates: boolean;
  files: Array<{ path: string; status: string; previousPath?: string; base?: string; head?: string }>;
}

export interface ResultFinding {
  ruleId: string;
  severity: 'high' | 'medium' | 'low';
  confidence: 'high' | 'medium' | 'low';
  file: string;
  line?: number;
  side: 'head' | 'base';
  title: string;
  fingerprint: string;
  evidence?: { before?: string; after?: string };
}

export interface Result {
  pr: PrMeta;
  touchesGates: boolean;
  filesAnalyzed: number;
  findings: ResultFinding[];
}

export type LabelValue = 'tp' | 'tj' | 'fp' | 'unsure';
export interface Label {
  fingerprint: string;
  ruleId: string;
  label: LabelValue;
  note: string;
  labeler: string;
  ts: string;
}

export interface SampleItem {
  fingerprint: string;
  ruleId: string;
  pr: PrMeta;
  finding: ResultFinding;
}

export function readJsonl<T>(file: string): T[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as T);
}

export function writeJsonl(file: string, rows: unknown[]): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
}

export function appendJsonl(file: string, row: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(row)}\n`);
}

export function prKey(pr: Pick<PrMeta, 'repo' | 'number'>): string {
  return `${pr.repo.replace('/', '__')}__${pr.number}`;
}

/** Deterministic PRNG (mulberry32) for sampling and bootstrap. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SEED = 20261205;

export function log(message: string): void {
  process.stderr.write(`[bench] ${message}\n`);
}
