#!/usr/bin/env node
/** Step 4: stratified sample for labeling — ≤ 40 findings per rule, ≤ 3 per repository, fixed seed. */
import path from 'node:path';
import { FILES, log, type Result, readJsonl, rng, type SampleItem, SEED, writeJsonl } from './common.ts';

export function stratifiedSample(results: Result[], perRule = 40, perRepo = 3, seed = SEED): SampleItem[] {
  const byRule = new Map<string, SampleItem[]>();
  const seen = new Set<string>();
  for (const r of results) {
    for (const f of r.findings) {
      const key = `${f.fingerprint}\0${r.pr.url}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const list = byRule.get(f.ruleId) ?? [];
      list.push({ fingerprint: f.fingerprint, ruleId: f.ruleId, pr: r.pr, finding: f });
      byRule.set(f.ruleId, list);
    }
  }
  const random = rng(seed);
  const out: SampleItem[] = [];
  for (const rule of [...byRule.keys()].sort()) {
    const items = (byRule.get(rule) ?? []).sort((a, b) => (a.pr.url + a.fingerprint < b.pr.url + b.fingerprint ? -1 : 1));
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j] as SampleItem, items[i] as SampleItem];
    }
    const perRepoCount = new Map<string, number>();
    let taken = 0;
    for (const item of items) {
      if (taken >= perRule) break;
      const n = perRepoCount.get(item.pr.repo) ?? 0;
      if (n >= perRepo) continue;
      perRepoCount.set(item.pr.repo, n + 1);
      out.push(item);
      taken++;
    }
  }
  return out;
}

function main(): void {
  const sample = stratifiedSample(readJsonl<Result>(FILES.results));
  writeJsonl(FILES.sample, sample);
  log(`wrote ${sample.length} sampled findings to ${path.relative(process.cwd(), FILES.sample)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) main();
