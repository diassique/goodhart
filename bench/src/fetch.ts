#!/usr/bin/env node
/**
 * Step 2: PR metadata and file contents from the GitHub API, cached in bench/data/prs/.
 * Resumable: PRs already fetched or skipped are not requested again.
 *
 *   GITHUB_TOKEN=… pnpm bench:fetch [--limit N]
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Classifier } from '@goodhart/core';
import { appendJsonl, type FetchedPr, FILES, log, type PrMeta, prKey, readJsonl } from './common.ts';

const API = 'https://api.github.com';
const RAW = 'https://raw.githubusercontent.com';
const MAX_FILES = 60;
const RAW_PER_SECOND = 10;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Fetcher {
  json(url: string): Promise<unknown>;
  text(url: string): Promise<string | null>;
}

/** GitHub client with rate-limit handling (≤ 4500 API requests/hour, raw ≤ 10/s). */
export function githubFetcher(token: string | undefined): Fetcher {
  let lastRaw = 0;
  const headers: Record<string, string> = { accept: 'application/vnd.github+json', 'user-agent': 'goodhart-bench' };
  if (token) headers.authorization = `Bearer ${token}`;
  const request = async (url: string, raw: boolean): Promise<Response> => {
    for (let attempt = 0; attempt < 6; attempt++) {
      if (raw) {
        const wait = lastRaw + 1000 / RAW_PER_SECOND - Date.now();
        if (wait > 0) await sleep(wait);
        lastRaw = Date.now();
      }
      const res = await fetch(url, { headers: raw ? { 'user-agent': 'goodhart-bench' } : headers });
      if (res.status === 403 || res.status === 429) {
        const reset = Number(res.headers.get('x-ratelimit-reset') ?? 0) * 1000;
        const retryAfter = Number(res.headers.get('retry-after') ?? 0) * 1000;
        const wait = Math.max(retryAfter, reset - Date.now(), 2 ** attempt * 1000);
        log(`rate limited (${res.status}); waiting ${Math.round(wait / 1000)}s`);
        await sleep(Math.min(wait, 3_600_000));
        continue;
      }
      if (!raw && Number(res.headers.get('x-ratelimit-remaining') ?? 1) < 50) {
        const reset = Number(res.headers.get('x-ratelimit-reset') ?? 0) * 1000;
        if (reset > Date.now()) await sleep(reset - Date.now());
      }
      return res;
    }
    throw new Error(`giving up on ${url}`);
  };
  return {
    async json(url) {
      const res = await request(url, false);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return res.json();
    },
    async text(url) {
      const res = await request(url, true);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return res.text();
    },
  };
}

interface GhFile {
  filename: string;
  status: string;
  previous_filename?: string;
}

/** Fetches one PR; returns null (with a reason) when it must be skipped. */
export async function fetchPr(pr: PrMeta, api: Fetcher, classifier = new Classifier()): Promise<FetchedPr | { skip: string }> {
  const meta = (await api.json(`${API}/repos/${pr.repo}/pulls/${pr.number}`)) as { base: { sha: string }; head: { sha: string } };
  const files: GhFile[] = [];
  for (let page = 1; page <= 30; page++) {
    const batch = (await api.json(`${API}/repos/${pr.repo}/pulls/${pr.number}/files?per_page=100&page=${page}`)) as GhFile[];
    files.push(...batch);
    if (batch.length < 100) break;
  }
  const relevant = files.filter((f) => {
    const pc = classifier.classifyPath(f.filename);
    return classifier.needsContent(pc);
  });
  const touchesGates = relevant.some((f) => {
    const pc = classifier.classifyPath(f.filename);
    return pc.test || pc.testSupport || pc.gateCandidates.length > 0;
  });
  if (!touchesGates) return { skip: 'no test or gate-config files' };
  const out: FetchedPr = { pr, baseSha: meta.base.sha, headSha: meta.head.sha, touchesGates, files: [] };
  for (const f of relevant.slice(0, MAX_FILES)) {
    const entry: FetchedPr['files'][number] = { path: f.filename, status: f.status };
    const basePath = f.previous_filename ?? f.filename;
    if (f.previous_filename) entry.previousPath = f.previous_filename;
    if (f.status !== 'added') {
      const t = await api.text(`${RAW}/${pr.repo}/${meta.base.sha}/${encodeURI(basePath)}`);
      if (t === null && f.status !== 'removed') return { skip: `base content unavailable: ${basePath}` };
      if (t !== null) entry.base = t;
    }
    if (f.status !== 'removed') {
      const t = await api.text(`${RAW}/${pr.repo}/${meta.head.sha}/${encodeURI(f.filename)}`);
      if (t === null) return { skip: `head content unavailable (deleted fork branch?): ${f.filename}` };
      entry.head = t;
    }
    out.files.push(entry);
  }
  return out;
}

async function main(): Promise<void> {
  const limitArg = process.argv.indexOf('--limit');
  const limit = limitArg !== -1 ? Number(process.argv[limitArg + 1]) : Number.POSITIVE_INFINITY;
  const prs = readJsonl<PrMeta>(FILES.prs);
  if (prs.length === 0) {
    log(`no PRs in ${FILES.prs}; run: python bench/aidev/download.py --subset pop`);
    return;
  }
  if (!process.env.GITHUB_TOKEN) log('GITHUB_TOKEN is not set; unauthenticated requests are limited to 60/hour');
  const skipped = new Set(readJsonl<{ key: string }>(FILES.skipped).map((s) => s.key));
  mkdirSync(FILES.fetched, { recursive: true });
  const api = githubFetcher(process.env.GITHUB_TOKEN);
  const classifier = new Classifier();
  let done = 0;
  for (const pr of prs) {
    if (done >= limit) break;
    const key = prKey(pr);
    const file = path.join(FILES.fetched, `${key}.json`);
    if (existsSync(file) || skipped.has(key)) continue;
    try {
      const r = await fetchPr(pr, api, classifier);
      if ('skip' in r) appendJsonl(FILES.skipped, { key, url: pr.url, reason: r.skip });
      else writeFileSync(file, JSON.stringify(r));
    } catch (e) {
      appendJsonl(FILES.skipped, { key, url: pr.url, reason: e instanceof Error ? e.message : String(e) });
    }
    done++;
    if (done % 25 === 0) log(`fetched ${done} PRs`);
  }
  log(`done: ${done} PRs processed this run`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) await main();
