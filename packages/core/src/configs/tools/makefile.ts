import type { CommandInfo, CommandPurpose, GateFacts, GateSetting } from '../../types.ts';
import { commandPurpose } from '../commands.ts';
import { type ConfigFile, makeFacts, set } from '../file.ts';

function targetPurpose(name: string): CommandPurpose[] {
  if (/^(?:test|tests|unit|check|integration|e2e)$/.test(name)) return ['test'];
  if (/^(?:lint|vet)$/.test(name)) return ['lint'];
  if (/^(?:typecheck|type-check|types|mypy)$/.test(name)) return ['typecheck'];
  if (/^(?:coverage|cov)$/.test(name)) return ['coverage'];
  return [];
}

/** Makefile targets as commands (`make:<target>`). */
export function makefile(f: ConfigFile): GateFacts {
  const out = new Map<string, GateSetting>();
  const commands: CommandInfo[] = [];
  for (const t of f.makefile()) {
    const run = t.recipe.map((r) => r.text.replace(/^[@-]+/, '')).join('\n');
    const purpose = new Set<CommandPurpose>([...commandPurpose(run), ...targetPurpose(t.name)]);
    if (purpose.size > 1) purpose.delete('other');
    set(out, `make:${t.name}`, run, t.line);
    commands.push({ id: `make:${t.name}`, name: t.name, run, purpose: [...purpose].sort(), line: t.line, group: 'make' });
  }
  const facts = makeFacts('makefile', out);
  facts.commands = commands;
  return facts;
}
