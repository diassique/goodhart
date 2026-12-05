import type { CommandInfo, GateFacts, GateSetting } from '../../types.ts';
import { commandPurpose } from '../commands.ts';
import { type ConfigFile, makeFacts, set } from '../file.ts';

/** Husky hook scripts: effective (non-comment) command lines, and whether the script exits early. */
export function husky(f: ConfigFile): GateFacts {
  const out = new Map<string, GateSetting>();
  const commands: CommandInfo[] = [];
  const lines = f.text.split('\n');
  let first = true;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#') || /^\.\s+"\$\(dirname/.test(line) || /husky\.sh"?$/.test(line)) return;
    if (first) {
      first = false;
      if (/^(?:exit\s+0|exit|true)$/.test(line)) set(out, 'exits-early', true, i + 1);
    }
    commands.push({ id: `${f.name}:${commands.length}`, run: line, purpose: commandPurpose(line), line: i + 1, group: f.name });
  });
  set(out, 'command-count', commands.length, 1);
  const facts = makeFacts('husky', out);
  facts.commands = commands;
  return facts;
}
