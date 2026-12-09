import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AnalyzeOptions, Report } from '@goodhart/core';
import { afterEach, describe, expect, it } from 'vitest';
import { type ActionContext, type ActionDeps, approvalTrailers, type CommentApi, run } from '../src/main.ts';

const tmp: string[] = [];
afterEach(() => {
  for (const d of tmp.splice(0)) rmSync(d, { recursive: true, force: true });
});

function report(findings: number, failed = findings > 0): Report {
  const f = {
    ruleId: 'tests/skip-added',
    category: 'tests' as const,
    severity: 'high' as const,
    confidence: 'high' as const,
    file: 'tests/test_a.py',
    side: 'head' as const,
    line: 3,
    title: 'Skip marker added to an existing test: test_a',
    fingerprint: '0123456789abcdef',
    docsUrl: 'https://example.com',
  };
  return {
    schemaVersion: 1,
    tool: { name: 'goodhart', version: '0.1.0' },
    range: { base: 'abc', head: 'def', mode: 'range' },
    config: { preset: 'recommended', failOn: 'high', minConfidence: 'medium', source: 'head' },
    summary: {
      grade: findings ? 'D' : 'A',
      score: findings ? 70 : 100,
      counts: { high: findings, medium: 0, low: 0 },
      allowed: 0,
      allowsAdded: 0,
      filesChanged: 1,
      filesAnalyzed: 1,
      filesSkipped: 0,
      durationMs: 1,
      failed,
    },
    findings: Array.from({ length: findings }, () => f),
    allowedFindings: [],
    hiddenCount: 0,
    warnings: [],
  };
}

interface Recorder {
  outputs: Record<string, string>;
  failed: string[];
  notices: string[];
  warnings: string[];
  summary: string[];
  stdout: string[];
  analyzeCalls: AnalyzeOptions[];
  git: string[][];
  comments: {
    created: string[];
    updated: Array<[number, string]>;
    existing: Array<{ id: number; body: string; user: { type: string; login: string }; author_association?: string }>;
  };
}

function deps(context: ActionContext, inputs: Record<string, string>, result: Report): { d: ActionDeps; rec: Recorder } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'goodhart-action-'));
  tmp.push(dir);
  const rec: Recorder = {
    outputs: {},
    failed: [],
    notices: [],
    warnings: [],
    summary: [],
    stdout: [],
    analyzeCalls: [],
    git: [],
    comments: { created: [], updated: [], existing: [] },
  };
  const api: CommentApi = {
    list: async () => rec.comments.existing,
    create: async (_n, body) => {
      rec.comments.created.push(body);
    },
    update: async (id, body) => {
      rec.comments.updated.push([id, body]);
    },
  };
  const d: ActionDeps = {
    core: {
      getInput: (name: string) => inputs[name] ?? '',
      setOutput: (name: string, value: unknown) => {
        rec.outputs[name] = String(value);
      },
      setFailed: (m: string | Error) => {
        rec.failed.push(String(m));
      },
      notice: (m: string | Error) => {
        rec.notices.push(String(m));
      },
      warning: (m: string | Error) => {
        rec.warnings.push(String(m));
      },
      info: () => {},
      summary: {
        addRaw: (t: string) => {
          rec.summary.push(t);
          return { write: async () => undefined };
        },
      },
    } as unknown as ActionDeps['core'],
    context,
    env: { GITHUB_WORKSPACE: dir, RUNNER_TEMP: dir, GITHUB_SHA: 'def' },
    analyze: async (o) => {
      rec.analyzeCalls.push(o);
      return result;
    },
    git: async (args) => {
      rec.git.push(args);
      return { code: 0, stdout: '' };
    },
    comments: () => api,
    write: (t) => rec.stdout.push(t),
  };
  return { d, rec };
}

const pr = (fork = false): ActionContext => ({
  eventName: 'pull_request',
  payload: {
    pull_request: {
      number: 7,
      user: { login: 'author' },
      base: { sha: 'abc', repo: { full_name: 'o/r' } },
      head: { sha: 'def', repo: { full_name: fork ? 'someone/r' : 'o/r' } },
    },
  },
  repo: { owner: 'o', repo: 'r' },
  serverUrl: 'https://github.com',
});

describe('GitHub Action', () => {
  it('pull request with findings: annotations, summary, comment, outputs, failure', async () => {
    const { d, rec } = deps(pr(), { 'github-token': 't', 'sarif-file': 'out/goodhart.sarif' }, report(2));
    expect(await run(d)).toBe(1);
    expect(rec.analyzeCalls[0]).toMatchObject({ base: 'abc', head: 'def', committed: true, mergeBase: true, failOn: 'high' });
    expect(rec.stdout.join('')).toContain('::error file=tests/test_a.py,line=3');
    expect(rec.summary[0]).toContain('<!-- goodhart:report v1 -->');
    expect(rec.summary[0]).toContain('https://github.com/o/r/blob/def/tests/test_a.py#L3');
    expect(rec.comments.created).toHaveLength(1);
    expect(rec.comments.created[0]).toContain('/goodhart allow <rule-id>');
    expect(rec.outputs).toMatchObject({ grade: 'D', score: '70', high: '2', medium: '0', low: '0' });
    expect(JSON.parse(readFileSync(rec.outputs['report-path'] as string, 'utf8')).summary.counts.high).toBe(2);
    expect(JSON.parse(readFileSync(path.join(d.env.GITHUB_WORKSPACE as string, 'out', 'goodhart.sarif'), 'utf8')).version).toBe('2.1.0');
    expect(rec.failed[0]).toMatch(/^Goodhart: gate integrity D/);
  });

  it('updates the sticky comment and reports a clean run', async () => {
    const { d, rec } = deps(pr(), { 'github-token': 't' }, report(0));
    rec.comments.existing.push({ id: 42, body: '<!-- goodhart:report v1 -->\nold', user: { type: 'Bot', login: 'github-actions[bot]' } });
    expect(await run(d)).toBe(0);
    expect(rec.comments.updated[0]?.[0]).toBe(42);
    expect(rec.comments.updated[0]?.[1]).toContain('✅ No weakened gates (A, 100/100)');
    expect(rec.comments.created).toEqual([]);
  });

  it('does not comment on clean runs unless comment: always', async () => {
    const a = deps(pr(), { 'github-token': 't' }, report(0));
    await run(a.d);
    expect(a.rec.comments.created).toEqual([]);
    const b = deps(pr(), { 'github-token': 't', comment: 'always' }, report(0));
    await run(b.d);
    expect(b.rec.comments.created).toHaveLength(1);
  });

  it('skips the comment for fork PRs but keeps annotations and the exit code', async () => {
    const { d, rec } = deps(pr(true), { 'github-token': 't' }, report(1));
    expect(await run(d)).toBe(1);
    expect(rec.comments.created).toEqual([]);
    expect(rec.notices[0]).toContain('fork');
    expect(rec.stdout.join('')).toContain('::error');
  });

  it('push events compare before..after; a zero before falls back to the default branch', async () => {
    const push = (before: string): ActionContext => ({
      eventName: 'push',
      payload: { before, after: 'bbb', repository: { default_branch: 'trunk' } },
      repo: { owner: 'o', repo: 'r' },
      serverUrl: 'https://github.com',
    });
    const a = deps(push('aaa'), {}, report(0));
    await run(a.d);
    expect(a.rec.analyzeCalls[0]).toMatchObject({ base: 'aaa', head: 'bbb', mergeBase: false });
    const b = deps(push('0'.repeat(40)), {}, report(0));
    await run(b.d);
    expect(b.rec.analyzeCalls[0]).toMatchObject({ base: 'origin/trunk', head: 'bbb', mergeBase: true });
    const c = deps(push('aaa'), { base: 'v1.0.0', 'fail-on': 'none', comment: 'false', annotations: 'false' }, report(1, false));
    expect(await run(c.d)).toBe(0);
    expect(c.rec.analyzeCalls[0]).toMatchObject({ base: 'v1.0.0', failOn: 'none' });
    expect(c.rec.stdout).toEqual([]);
  });

  it('fetches missing commits in shallow checkouts and respects GOODHART_DISABLE', async () => {
    const { d, rec } = deps(pr(), {}, report(0));
    d.git = async (args) => {
      rec.git.push(args);
      return { code: args[0] === 'cat-file' ? 1 : 0, stdout: '' };
    };
    await run(d);
    expect(rec.git.some((a) => a[0] === 'fetch' && a.includes('--depth=200') && a.includes('abc'))).toBe(true);
    expect(rec.analyzeCalls[0]?.head).toBe('HEAD');
    const off = deps(pr(), {}, report(3));
    off.d.env.GOODHART_DISABLE = '1';
    expect(await run(off.d)).toBe(0);
    expect(off.rec.analyzeCalls).toEqual([]);
  });

  it('passes /goodhart allow approvals from people with write access to the analysis', async () => {
    const { d, rec } = deps(pr(), { 'github-token': 't' }, report(0));
    const user = (login: string) => ({ type: 'User', login });
    rec.comments.existing.push(
      {
        id: 1,
        body: 'LGTM\r\n/goodhart allow tests/skip-added test_a — flaky upstream, see #12\r\n',
        user: user('lead'),
        author_association: 'MEMBER',
      },
      { id: 2, body: '/goodhart allow tests/test-deleted — please', user: user('stranger'), author_association: 'CONTRIBUTOR' },
      { id: 3, body: '/goodhart allow tests/skip-added — mine', user: user('author'), author_association: 'OWNER' },
      { id: 4, body: '/goodhart allow gates/ci-weakened — bot', user: { type: 'Bot', login: 'x[bot]' }, author_association: 'MEMBER' },
    );
    await run(d);
    expect(rec.analyzeCalls[0]?.allowTrailers).toEqual([
      'Goodhart-Allow: tests/skip-added test_a — flaky upstream, see #12 (approved by @lead)',
    ]);
    const off = deps(pr(), { 'github-token': 't', 'comment-approvals': 'false' }, report(0));
    off.rec.comments.existing.push(...rec.comments.existing);
    await run(off.d);
    expect(off.rec.analyzeCalls[0]?.allowTrailers).toBeUndefined();
  });

  it('approval lines must start the line', () => {
    const c = (body: string) => ({ id: 1, body, user: { login: 'lead', type: 'User' }, author_association: 'OWNER' });
    expect(approvalTrailers([c('> /goodhart allow tests/skip-added — quoted')], 'author')).toEqual([]);
    expect(approvalTrailers([c('  /GOODHART allow  tests/skip-added: ok  ')], 'author')).toEqual([
      'Goodhart-Allow: tests/skip-added: ok (approved by @lead)',
    ]);
  });

  it('invalid inputs fail the step with a usage error', async () => {
    const { d, rec } = deps(pr(), { 'fail-on': 'sometimes' }, report(0));
    expect(await run(d)).toBe(2);
    expect(rec.failed[0]).toContain('Invalid fail-on');
  });
});
