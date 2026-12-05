import type { CommandInfo, CommandPurpose, GateFacts, GateSetting } from '../../types.ts';
import { commandPurpose, scriptNamePurpose } from '../commands.ts';
import { type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject } from '../formats/doc.ts';

/** package.json scripts as commands (`scripts.<name>`). */
export function packageJson(f: ConfigFile): GateFacts {
  const doc = f.json();
  const out = new Map<string, GateSetting>();
  const commands: CommandInfo[] = [];
  const scripts = getIn(doc.value, ['scripts']);
  if (isObject(scripts)) {
    for (const [name, run] of Object.entries(scripts)) {
      if (typeof run !== 'string') continue;
      const line = doc.lineOf(['scripts', name]);
      set(out, `scripts.${name}`, run, line);
      const purpose = new Set<CommandPurpose>([...commandPurpose(run), ...scriptNamePurpose(name)]);
      if (purpose.size > 1) purpose.delete('other');
      commands.push({ id: `scripts.${name}`, name, run, purpose: [...purpose].sort(), line, group: 'scripts' });
    }
  }
  const facts = makeFacts('package-json', out);
  facts.commands = commands;
  return facts;
}
