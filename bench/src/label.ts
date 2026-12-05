#!/usr/bin/env node
/**
 * Step 5: terminal labeling UI. Labels are assigned by a person, never by a model.
 *   1 = tp (weakening, not justified)   2 = tj (weakening, justified in the PR/commit)
 *   3 = fp (not a weakening)            4 = unsure
 *   o = open the PR in a browser        n = add a note        q = save and quit
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appendJsonl, type FetchedPr, FILES, type Label, type LabelValue, prKey, readJsonl, type SampleItem } from './common.ts';

const KEYS: Record<string, LabelValue> = { '1': 'tp', '2': 'tj', '3': 'fp', '4': 'unsure' };

function context(item: SampleItem): string {
  const file = path.join(FILES.fetched, `${prKey(item.pr)}.json`);
  if (!existsSync(file) || item.finding.line === undefined) return '';
  const fetched = JSON.parse(readFileSync(file, 'utf8')) as FetchedPr;
  const f = fetched.files.find((x) => x.path === item.finding.file || x.previousPath === item.finding.file);
  const text = item.finding.side === 'base' ? f?.base : f?.head;
  if (!text) return '';
  const lines = text.split('\n');
  const at = item.finding.line;
  const from = Math.max(1, at - 10);
  const to = Math.min(lines.length, at + 10);
  const out: string[] = [];
  for (let n = from; n <= to; n++) out.push(`${n === at ? '>' : ' '}${String(n).padStart(5)} │ ${lines[n - 1] ?? ''}`);
  return out.join('\n');
}

function openUrl(url: string): void {
  const cmd = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  execFile(cmd, [url], () => {});
}

function readKey(): Promise<string> {
  return new Promise((resolve) => {
    process.stdin.once('data', (d) => resolve(String(d)));
  });
}

async function readLine(prompt: string): Promise<string> {
  process.stdin.setRawMode?.(false);
  process.stdout.write(prompt);
  const line = await new Promise<string>((resolve) => process.stdin.once('data', (d) => resolve(String(d).trim())));
  process.stdin.setRawMode?.(true);
  return line;
}

async function main(): Promise<void> {
  const sample = readJsonl<SampleItem>(FILES.sample);
  const done = new Set(readJsonl<Label>(FILES.labels).map((l) => l.fingerprint));
  const todo = sample.filter((s) => !done.has(s.fingerprint));
  const labeler = process.env.BENCH_LABELER ?? os.userInfo().username;
  if (todo.length === 0) {
    process.stdout.write(`Nothing to label (${sample.length} sampled, ${done.size} labeled).\n`);
    return;
  }
  if (!process.stdin.isTTY) throw new Error('bench:label needs an interactive terminal');
  process.stdin.setRawMode(true);
  process.stdin.resume();
  for (const [i, item] of todo.entries()) {
    const f = item.finding;
    process.stdout.write('\x1b[2J\x1b[H');
    process.stdout.write(
      `[${i + 1}/${todo.length}]  ${item.ruleId}  (${f.severity}/${f.confidence})\n${item.pr.url}\n${item.pr.agent} · ${f.file}:${f.line ?? '-'}\n\n${f.title}\n\n`,
    );
    if (f.evidence?.before)
      process.stdout.write(
        `${f.evidence.before
          .split('\n')
          .map((l) => `- ${l}`)
          .join('\n')}\n`,
      );
    if (f.evidence?.after)
      process.stdout.write(
        `${f.evidence.after
          .split('\n')
          .map((l) => `+ ${l}`)
          .join('\n')}\n`,
      );
    process.stdout.write(`\n${context(item)}\n\n[1] tp  [2] tj  [3] fp  [4] unsure  [o] open PR  [n] note  [q] quit\n`);
    let note = '';
    for (;;) {
      const key = await readKey();
      if (key === 'q' || key === '\u0003') {
        process.stdin.setRawMode(false);
        process.stdout.write('Saved.\n');
        process.exit(0);
      }
      if (key === 'o') {
        openUrl(item.pr.url);
        continue;
      }
      if (key === 'n') {
        note = await readLine('note: ');
        continue;
      }
      const label = KEYS[key];
      if (!label) continue;
      appendJsonl(FILES.labels, {
        fingerprint: item.fingerprint,
        ruleId: item.ruleId,
        label,
        note,
        labeler,
        ts: new Date().toISOString(),
      } satisfies Label);
      break;
    }
  }
  process.stdin.setRawMode(false);
  process.stdout.write('All sampled findings are labeled.\n');
  process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) await main();
