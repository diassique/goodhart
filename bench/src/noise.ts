#!/usr/bin/env node
/**
 * Noise check for the experimental source rules: every source file of a corpus is analyzed as new code next to the
 * corpus's own tests, which stay unchanged, with the strict preset. Ordinary code should give no findings.
 *   pnpm --filter @goodhart/bench run noise <root> <file regex> [<test path regex>]
 *   pnpm --filter @goodhart/bench run noise "$(python -c 'import pandas,os;print(os.path.dirname(pandas.__file__))')" '\.py$' '(^|/)tests/'
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { analyze, MemoryChangeSource } from '@goodhart/core';

const [root, extArg, testsArg] = process.argv.slice(2) as [string, string, string | undefined];
const ext = new RegExp(extArg);
const isTest = (rel: string) => (testsArg ? new RegExp(testsArg).test(rel) : false);

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    let st: ReturnType<typeof statSync>;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (!/^(?:site-packages|idlelib|testdata)$/.test(name)) walk(p, out);
    } else if (ext.test(name) && st.size < 400_000) out.push(p);
  }
}

const all: string[] = [];
walk(root, all);
const rel = (f: string) => path.relative(root, f).replace(/\\/g, '/');
const tests: Record<string, string> = {};
const sources: string[] = [];
for (const f of all) {
  if (isTest(rel(f))) tests[rel(f)] = readFileSync(f, 'utf8');
  else sources.push(f);
}
const counts = new Map<string, number>();
const examples: string[] = [];
const BATCH = 60;
for (let i = 0; i < sources.length; i += BATCH) {
  const head: Record<string, string> = { ...tests };
  for (const f of sources.slice(i, i + BATCH)) head[rel(f)] = readFileSync(f, 'utf8');
  const r = await analyze({ source: new MemoryChangeSource({ base: tests, head }), config: { preset: 'strict', minConfidence: 'low' } });
  for (const f of r.findings) {
    if (!f.ruleId.startsWith('source/')) continue;
    const k = `${f.ruleId} [${f.confidence}]`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
    if (examples.length < 60)
      examples.push(`${f.ruleId} ${f.confidence} ${f.file}:${f.line} ${f.title.slice(0, 80)} :: ${f.evidence?.after?.slice(0, 90) ?? ''}`);
  }
}
console.log(`${sources.length} source files, ${Object.keys(tests).length} unchanged test files`);
console.log(
  [...counts]
    .sort()
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n'),
);
console.log(examples.join('\n'));
