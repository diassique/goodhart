import type { CommandInfo, GateFacts, GateSetting } from '../../types.ts';
import { type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject } from '../formats/doc.ts';

/** Claude Code settings: hook commands (`hooks.<Event>[i].hooks[j]`) and `disableAllHooks`. */
export function claudeSettings(f: ConfigFile): GateFacts {
  const doc = f.json();
  const out = new Map<string, GateSetting>();
  const commands: CommandInfo[] = [];
  const disable = getIn(doc.value, ['disableAllHooks']);
  if (disable !== undefined) set(out, 'disableAllHooks', disable, doc.lineOf(['disableAllHooks']));
  const hooks = getIn(doc.value, ['hooks']);
  if (hooks !== undefined) set(out, 'hooks', hooks, doc.lineOf(['hooks']));
  if (isObject(hooks)) {
    for (const [event, groups] of Object.entries(hooks)) {
      if (!Array.isArray(groups)) continue;
      groups.forEach((g, i) => {
        if (!isObject(g) || !Array.isArray(g.hooks)) return;
        g.hooks.forEach((h, j) => {
          if (!isObject(h) || typeof h.command !== 'string') return;
          commands.push({
            id: `hooks.${event}[${i}].hooks[${j}]`,
            name: event,
            run: h.command,
            purpose: /goodhart/.test(h.command) ? ['test'] : ['other'],
            line: doc.lineOf(['hooks', event, i, 'hooks', j]),
            group: event,
          });
        });
      });
    }
  }
  const facts = makeFacts('claude-settings', out);
  facts.commands = commands;
  return facts;
}
