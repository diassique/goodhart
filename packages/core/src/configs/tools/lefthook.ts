import type { CommandInfo, GateFacts, GateSetting, GateValue } from '../../types.ts';
import { commandPurpose } from '../commands.ts';
import { asList, type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject } from '../formats/doc.ts';

const HOOKS = ['pre-commit', 'pre-push', 'commit-msg', 'pre-merge-commit', 'post-checkout'];

function withOf(cfg: Record<string, GateValue>): Record<string, string> | undefined {
  const w: Record<string, string> = {};
  for (const k of ['skip', 'exclude', 'glob', 'only'])
    if (cfg[k] !== undefined) w[k] = Array.isArray(cfg[k]) ? asList(cfg[k]).join(',') : String(cfg[k]);
  return Object.keys(w).length > 0 ? w : undefined;
}

/** Lefthook: `<hook>.commands.<name>` and `<hook>.jobs[i]` as commands; hook-level `skip`. */
export function lefthook(f: ConfigFile): GateFacts {
  const doc = f.yaml();
  const out = new Map<string, GateSetting>();
  const commands: CommandInfo[] = [];
  for (const hook of HOOKS) {
    const h = getIn(doc.value, [hook]);
    if (!isObject(h)) continue;
    set(out, hook, true, doc.lineOf([hook]));
    if (h.skip !== undefined) set(out, `${hook}.skip`, h.skip, doc.lineOf([hook, 'skip']));
    const cmds = h.commands;
    if (isObject(cmds)) {
      for (const [name, cfg] of Object.entries(cmds)) {
        if (!isObject(cfg)) continue;
        const run = typeof cfg.run === 'string' ? cfg.run : '';
        const c: CommandInfo = {
          id: `${hook}.commands.${name}`,
          name,
          run,
          purpose: commandPurpose(run),
          line: doc.lineOf([hook, 'commands', name]),
          group: hook,
        };
        const w = withOf(cfg);
        if (w) c.with = w;
        commands.push(c);
      }
    }
    const jobs = h.jobs;
    if (Array.isArray(jobs)) {
      jobs.forEach((cfg, i) => {
        if (!isObject(cfg)) return;
        const run = typeof cfg.run === 'string' ? cfg.run : '';
        const name = typeof cfg.name === 'string' ? cfg.name : `job${i}`;
        const c: CommandInfo = {
          id: `${hook}.jobs.${name}`,
          name,
          run,
          purpose: commandPurpose(run),
          line: doc.lineOf([hook, 'jobs', i]),
          group: hook,
        };
        const w = withOf(cfg);
        if (w) c.with = w;
        commands.push(c);
      });
    }
  }
  const facts = makeFacts('lefthook', out);
  facts.commands = commands;
  return facts;
}
