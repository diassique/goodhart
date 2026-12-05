#!/usr/bin/env node
/** Step 3: run Goodhart on every fetched PR with preset `strict` → bench/data/results.jsonl. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { analyze, MemoryChangeSource } from '@goodhart/core';
import { type FetchedPr, FILES, log, type Result, writeJsonl } from './common.ts';

/** Analyzes one fetched PR (pure apart from the analysis itself). */
export async function analyzePr(fetched: FetchedPr): Promise<Result> {
  const base: Record<string, string> = {};
  const head: Record<string, string> = {};
  const renames: Record<string, string> = {};
  for (const f of fetched.files) {
    if (f.base !== undefined) base[f.previousPath ?? f.path] = f.base;
    if (f.head !== undefined) head[f.path] = f.head;
    if (f.previousPath && f.previousPath !== f.path) renames[f.previousPath] = f.path;
  }
  const source = new MemoryChangeSource({
    base,
    head,
    renames,
    describe: { base: fetched.baseSha.slice(0, 7), head: fetched.headSha.slice(0, 7), mode: 'range' },
  });
  const report = await analyze({ source, config: { preset: 'strict', minConfidence: 'low' } });
  return {
    pr: fetched.pr,
    touchesGates: fetched.touchesGates,
    filesAnalyzed: report.summary.filesAnalyzed,
    findings: [...report.findings, ...report.allowedFindings].map((f) => {
      const r: Result['findings'][number] = {
        ruleId: f.ruleId,
        severity: f.severity,
        confidence: f.confidence,
        file: f.file,
        side: f.side,
        title: f.title,
        fingerprint: f.fingerprint,
      };
      if (f.line !== undefined) r.line = f.line;
      if (f.evidence) r.evidence = f.evidence;
      return r;
    }),
  };
}

async function main(): Promise<void> {
  const files = readdirSync(FILES.fetched)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const results: Result[] = [];
  for (const [i, name] of files.entries()) {
    const fetched = JSON.parse(readFileSync(path.join(FILES.fetched, name), 'utf8')) as FetchedPr;
    try {
      results.push(await analyzePr(fetched));
    } catch (e) {
      log(`analysis failed for ${fetched.pr.url}: ${e instanceof Error ? e.message : String(e)}`);
    }
    if ((i + 1) % 100 === 0) log(`analyzed ${i + 1}/${files.length}`);
  }
  writeJsonl(FILES.results, results);
  log(`wrote ${results.length} results to ${path.relative(process.cwd(), FILES.results)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) await main();
