import type { CommandInfo, CommandPurpose, GateFacts, GateSetting, GateValue } from '../../types.ts';
import { commandPurpose } from '../commands.ts';
import { asList, type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject, type ParsedDoc } from '../formats/doc.ts';

/** Purposes of well-known actions used instead of `run:`. */
export function usesPurpose(uses: string): CommandPurpose[] {
  const u = uses.toLowerCase();
  if (/golangci-lint-action|eslint|super-linter|ruff-action|biome|reviewdog/.test(u)) return ['lint'];
  if (/codecov-action|coveralls|coverage/.test(u)) return ['coverage'];
  if (/pre-commit\/action/.test(u)) return ['lint'];
  if (/cypress-io\/github-action|playwright/.test(u)) return ['test'];
  if (/goodhart/.test(u)) return ['other'];
  return ['other'];
}

function stringMap(v: GateValue | undefined): Record<string, string> | undefined {
  if (!isObject(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, x] of Object.entries(v)) out[k] = typeof x === 'string' ? x : JSON.stringify(x);
  return out;
}

function condText(v: GateValue | undefined): string | undefined {
  if (v === undefined || v === null) return undefined;
  return typeof v === 'string' ? v : JSON.stringify(v);
}

/** Workflow triggers normalized to `on.<event>` settings. */
function triggers(doc: ParsedDoc, out: Map<string, GateSetting>): void {
  const on = getIn(doc.value, ['on']) ?? getIn(doc.value, ['true']);
  const line = doc.lineOf(['on']);
  if (typeof on === 'string') set(out, `on.${on}`, true, line);
  else if (Array.isArray(on)) for (const e of asList(on)) set(out, `on.${e}`, true, line);
  else if (isObject(on)) {
    for (const [event, cfg] of Object.entries(on)) {
      set(out, `on.${event}`, cfg === null ? true : cfg, doc.lineOf(['on', event]));
      if (isObject(cfg)) {
        for (const k of ['paths', 'paths-ignore', 'branches', 'branches-ignore', 'types']) {
          if (cfg[k] !== undefined) set(out, `on.${event}.${k}`, asList(cfg[k]), doc.lineOf(['on', event, k]));
        }
      }
    }
  }
}

function matrixSize(v: GateValue | undefined): number | undefined {
  if (!isObject(v)) return undefined;
  let size = 1;
  let any = false;
  for (const [k, x] of Object.entries(v)) {
    if (k === 'include' || k === 'exclude') continue;
    if (Array.isArray(x)) {
      size *= Math.max(1, x.length);
      any = true;
    }
  }
  const include = v.include;
  if (Array.isArray(include)) {
    size += any ? 0 : include.length;
    any = true;
  }
  return any ? size : undefined;
}

/** GitHub Actions workflows: triggers, jobs and steps as commands. */
export function githubActions(f: ConfigFile): GateFacts {
  const doc = f.yaml();
  const out = new Map<string, GateSetting>();
  triggers(doc, out);
  const commands: CommandInfo[] = [];
  const jobs = getIn(doc.value, ['jobs']);
  if (isObject(jobs)) {
    for (const [jobId, job] of Object.entries(jobs)) {
      if (!isObject(job)) continue;
      const jobLine = doc.lineOf(['jobs', jobId]);
      set(out, `jobs.${jobId}`, true, jobLine);
      if (job.if !== undefined) set(out, `jobs.${jobId}.if`, condText(job.if) ?? '', doc.lineOf(['jobs', jobId, 'if']));
      if (job['continue-on-error'] !== undefined)
        set(out, `jobs.${jobId}.continue-on-error`, job['continue-on-error'], doc.lineOf(['jobs', jobId, 'continue-on-error']));
      const strategy = job.strategy;
      const ms = isObject(strategy) ? matrixSize(strategy.matrix) : undefined;
      if (ms !== undefined) set(out, `jobs.${jobId}.matrix-size`, ms, doc.lineOf(['jobs', jobId, 'strategy', 'matrix']));
      if (typeof job.uses === 'string') {
        // Reusable workflow call.
        const cmd: CommandInfo = {
          id: `jobs.${jobId}`,
          name: typeof job.name === 'string' ? job.name : jobId,
          run: job.uses,
          uses: job.uses,
          purpose: /test|lint|check|ci/i.test(`${jobId} ${job.uses}`) ? ['test'] : ['other'],
          line: jobLine,
          group: jobId,
        };
        const jobCond = condText(job.if);
        if (jobCond !== undefined) cmd.condition = jobCond;
        if (job['continue-on-error'] === true) cmd.continueOnError = true;
        commands.push(cmd);
      }
      const steps = job.steps;
      if (!Array.isArray(steps)) continue;
      steps.forEach((step, i) => {
        if (!isObject(step)) return;
        const run = typeof step.run === 'string' ? step.run : '';
        const uses = typeof step.uses === 'string' ? step.uses : undefined;
        const purpose = run ? commandPurpose(run) : uses ? usesPurpose(uses) : (['other'] as CommandPurpose[]);
        const cmd: CommandInfo = {
          id: `jobs.${jobId}.steps[${i}]`,
          run: run || uses || '',
          purpose,
          line: doc.lineOf(['jobs', jobId, 'steps', i]),
          group: jobId,
        };
        if (typeof step.name === 'string') cmd.name = step.name;
        else if (typeof step.id === 'string') cmd.name = step.id;
        if (uses) cmd.uses = uses;
        const w = stringMap(step.with);
        if (w) cmd.with = w;
        if (step['continue-on-error'] === true || step['continue-on-error'] === 'true' || job['continue-on-error'] === true) {
          cmd.continueOnError = true;
        }
        const conds = [condText(job.if), condText(step.if)].filter((x): x is string => x !== undefined);
        if (conds.length > 0) cmd.condition = conds.join(' && ');
        commands.push(cmd);
      });
    }
  }
  const env = getIn(doc.value, ['env']);
  if (isObject(env) && env.GOODHART_DISABLE !== undefined)
    set(out, 'env.GOODHART_DISABLE', env.GOODHART_DISABLE, doc.lineOf(['env', 'GOODHART_DISABLE']));
  const facts = makeFacts('github-actions', out);
  facts.commands = commands;
  return facts;
}
