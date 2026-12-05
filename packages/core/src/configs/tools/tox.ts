import type { CommandInfo, CommandPurpose, GateFacts, GateSetting } from '../../types.ts';
import { commandPurpose } from '../commands.ts';
import { type ConfigFile, makeFacts, set } from '../file.ts';

/** tox.ini: `commands` of each `testenv` section as commands (`tox:<env>`). */
export function tox(f: ConfigFile): GateFacts {
  const out = new Map<string, GateSetting>();
  const commands: CommandInfo[] = [];
  for (const s of f.ini()) {
    if (s.name !== 'testenv' && !s.name.startsWith('testenv:')) continue;
    const env = s.name === 'testenv' ? 'testenv' : s.name.slice('testenv:'.length);
    const e = s.entries.get('commands');
    if (!e) continue;
    const purpose = new Set<CommandPurpose>(commandPurpose(e.value));
    if (/^(?:lint|flake8|ruff|pylint)$/.test(env)) purpose.add('lint');
    if (/^(?:type|types|typecheck|mypy)$/.test(env)) purpose.add('typecheck');
    if (purpose.size > 1) purpose.delete('other');
    set(out, `tox:${env}`, e.value, e.line);
    commands.push({ id: `tox:${env}`, name: env, run: e.value, purpose: [...purpose].sort(), line: e.line, group: 'tox' });
  }
  const facts = makeFacts('tox', out);
  facts.commands = commands;
  return facts;
}
