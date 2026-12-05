import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as core from '@actions/core';
import * as github from '@actions/github';
import { type AnalyzeOptions, analyze, formatReport, GoodhartError, MARKDOWN_MARKER, type Report, type Severity } from '@goodhart/core';

type Core = Pick<typeof core, 'getInput' | 'setOutput' | 'setFailed' | 'notice' | 'warning' | 'info'> & {
  summary: { addRaw(text: string): { write(): Promise<unknown> } };
};

interface PullRequestPayload {
  number: number;
  base: { sha: string; repo?: { full_name?: string } };
  head: { sha: string; repo?: { full_name?: string } | null };
}

export interface ActionContext {
  eventName: string;
  payload: {
    pull_request?: PullRequestPayload;
    before?: string;
    after?: string;
    repository?: { default_branch?: string; full_name?: string };
  };
  repo: { owner: string; repo: string };
  serverUrl: string;
}

interface Comment {
  id: number;
  body?: string | null;
  user?: { login?: string; type?: string } | null;
}

export interface CommentApi {
  list(prNumber: number): Promise<Comment[]>;
  create(prNumber: number, body: string): Promise<void>;
  update(commentId: number, body: string): Promise<void>;
}

export interface ActionDeps {
  core: Core;
  context: ActionContext;
  env: NodeJS.ProcessEnv;
  analyze: (opts: AnalyzeOptions) => Promise<Report>;
  git: (args: string[], cwd: string) => Promise<{ code: number; stdout: string }>;
  comments: (token: string) => CommentApi;
  write: (text: string) => void;
}

const ZERO_SHA = /^0+$/;

function gitExec(args: string[], cwd: string): Promise<{ code: number; stdout: string }> {
  return new Promise((resolve) => {
    execFile('git', ['-C', cwd, ...args], { windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout) });
    });
  });
}

function octokitComments(token: string): CommentApi {
  const octokit = github.getOctokit(token);
  const { owner, repo } = github.context.repo;
  return {
    async list(prNumber) {
      return (await octokit.paginate(octokit.rest.issues.listComments, {
        owner,
        repo,
        issue_number: prNumber,
        per_page: 100,
      })) as Comment[];
    },
    async create(prNumber, body) {
      await octokit.rest.issues.createComment({ owner, repo, issue_number: prNumber, body });
    },
    async update(commentId, body) {
      await octokit.rest.issues.updateComment({ owner, repo, comment_id: commentId, body });
    },
  };
}

export function defaultDeps(): ActionDeps {
  return {
    core,
    context: {
      eventName: github.context.eventName,
      payload: github.context.payload as ActionContext['payload'],
      repo: github.context.repo,
      serverUrl: github.context.serverUrl,
    },
    env: process.env,
    analyze,
    git: gitExec,
    comments: octokitComments,
    write: (t) => process.stdout.write(t),
  };
}

/** Base and head per event. */
export async function resolveRange(deps: ActionDeps, cwd: string): Promise<{ base: string; head: string; mergeBase: boolean }> {
  const { context } = deps;
  const input = deps.core.getInput('base');
  const pr = context.payload.pull_request;
  let base: string;
  let head = 'HEAD';
  let mergeBase = true;
  if (pr) {
    base = pr.base.sha;
    head = pr.head.sha;
  } else if (context.eventName === 'push' && context.payload.after) {
    head = context.payload.after;
    const before = context.payload.before ?? '';
    if (before && !ZERO_SHA.test(before)) {
      base = before;
      mergeBase = false;
    } else {
      base = `origin/${context.payload.repository?.default_branch ?? 'main'}`;
    }
  } else {
    base = `origin/${context.payload.repository?.default_branch ?? 'main'}`;
  }
  if (input) base = input;
  // Make sure both commits exist locally (shallow checkouts).
  for (const sha of [base, head]) {
    if (sha === 'HEAD') continue;
    const exists = await deps.git(['cat-file', '-e', `${sha}^{commit}`], cwd);
    if (exists.code !== 0) {
      const ref = sha.replace(/^origin\//, '');
      await deps.git(['fetch', '--no-tags', '--prune', '--depth=200', 'origin', ref], cwd);
    }
  }
  if (head !== 'HEAD' && (await deps.git(['cat-file', '-e', `${head}^{commit}`], cwd)).code !== 0) head = 'HEAD';
  return { base, head, mergeBase };
}

function failOnInput(v: string): Severity | 'none' {
  if (v === '' || v === 'high' || v === 'medium' || v === 'low' || v === 'none') return (v || 'high') as Severity | 'none';
  throw new GoodhartError('USAGE', `Invalid fail-on input: ${v}`);
}

async function postComment(deps: ActionDeps, report: Report, markdown: string): Promise<void> {
  const mode = deps.core.getInput('comment') || 'true';
  const pr = deps.context.payload.pull_request;
  if (mode === 'false' || !pr) return;
  const headRepo = pr.head.repo?.full_name;
  const baseRepo = pr.base.repo?.full_name;
  if (headRepo && baseRepo && headRepo !== baseRepo) {
    deps.core.notice(
      'Goodhart: pull request from a fork; the token is read-only, so the PR comment is skipped. See the annotations and the job summary.',
    );
    return;
  }
  const token = deps.core.getInput('github-token');
  if (!token) {
    deps.core.warning('Goodhart: no github-token; skipping the PR comment.');
    return;
  }
  try {
    const api = deps.comments(token);
    const existing = (await api.list(pr.number)).find(
      (c) => c.body?.includes(MARKDOWN_MARKER) && (c.user?.type === 'Bot' || c.user?.login === 'github-actions[bot]'),
    );
    const hasFindings = report.findings.length > 0;
    if (existing) {
      await api.update(existing.id, markdown);
    } else if (hasFindings || mode === 'always') {
      await api.create(pr.number, markdown);
    }
  } catch (e) {
    deps.core.warning(`Goodhart: could not post the PR comment: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The GitHub Action entry. Returns the exit code. */
export async function run(deps: ActionDeps = defaultDeps()): Promise<number> {
  try {
    if (deps.env.GOODHART_DISABLE === '1') {
      deps.core.notice('Goodhart disabled by GOODHART_DISABLE');
      return 0;
    }
    const cwd = deps.env.GITHUB_WORKSPACE ?? process.cwd();
    const range = await resolveRange(deps, cwd);
    const configInput = deps.core.getInput('config');
    const opts: AnalyzeOptions = {
      cwd,
      base: range.base,
      head: range.head,
      committed: true,
      mergeBase: range.mergeBase,
      failOn: failOnInput(deps.core.getInput('fail-on')),
    };
    if (configInput) opts.config = configInput;
    let report = await deps.analyze(opts);
    if (report.warnings.some((w) => w.code === 'shallow-clone')) {
      deps.core.info('Goodhart: shallow clone without a merge base; fetching more history and retrying');
      await deps.git(['fetch', '--no-tags', '--deepen=200', 'origin'], cwd);
      report = await deps.analyze(opts);
    }
    const tmp = deps.env.RUNNER_TEMP ?? cwd;
    const reportPath = path.join(tmp, 'goodhart-report.json');
    await mkdir(path.dirname(reportPath), { recursive: true });
    await writeFile(reportPath, formatReport(report, 'json'));
    if ((deps.core.getInput('annotations') || 'true') !== 'false') deps.write(formatReport(report, 'github'));
    const headSha = range.head === 'HEAD' ? (deps.context.payload.pull_request?.head.sha ?? deps.env.GITHUB_SHA ?? 'HEAD') : range.head;
    const linkBase = `${deps.context.serverUrl}/${deps.context.repo.owner}/${deps.context.repo.repo}/blob/${headSha}`;
    const markdown = formatReport(report, 'markdown', { linkBase });
    try {
      await deps.core.summary.addRaw(markdown).write();
    } catch {
      // No step summary outside GitHub Actions.
    }
    const sarif = deps.core.getInput('sarif-file');
    if (sarif) {
      const out = path.resolve(cwd, sarif);
      await mkdir(path.dirname(out), { recursive: true });
      await writeFile(out, formatReport(report, 'sarif'));
    }
    await postComment(deps, report, markdown);
    deps.core.setOutput('grade', report.summary.grade);
    deps.core.setOutput('score', String(report.summary.score));
    deps.core.setOutput('high', String(report.summary.counts.high));
    deps.core.setOutput('medium', String(report.summary.counts.medium));
    deps.core.setOutput('low', String(report.summary.counts.low));
    deps.core.setOutput('report-path', reportPath);
    if (report.summary.failed) {
      deps.core.setFailed(
        `Goodhart: gate integrity ${report.summary.grade} (${report.summary.score}/100) with findings at or above fail-on (${report.config.failOn})`,
      );
      return 1;
    }
    return 0;
  } catch (e) {
    deps.core.setFailed(`Goodhart: ${e instanceof Error ? e.message : String(e)}`);
    return e instanceof GoodhartError && (e.code === 'USAGE' || e.code === 'CONFIG') ? 2 : 3;
  }
}
