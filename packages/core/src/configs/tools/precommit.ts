import type { CommandInfo, CommandPurpose, GateFacts, GateSetting } from '../../types.ts';
import { commandPurpose } from '../commands.ts';
import { asList, type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject } from '../formats/doc.ts';

const HOOK_PURPOSE: Array<[RegExp, CommandPurpose]> = [
  [
    /^(?:ruff|ruff-check|flake8|pylint|eslint|biome-(?:check|lint|ci)|golangci-lint\S*|shellcheck|stylelint|oxlint|hadolint|yamllint|markdownlint\S*)$/,
    'lint',
  ],
  [/^(?:mypy|pyright|basedpyright|tsc|typescript|vue-tsc|go-vet\S*|pytype)$/, 'typecheck'],
  [/^(?:pytest\S*|jest|vitest|go-test\S*|go-unit-tests|unittest|tox|nox)$/, 'test'],
  [/^goodhart$/, 'test'],
];

function hookPurpose(id: string, entry: string): CommandPurpose[] {
  for (const [re, p] of HOOK_PURPOSE) if (re.test(id)) return [p];
  return entry ? commandPurpose(entry) : ['other'];
}

/** pre-commit: hooks as commands (`repos[i].hooks[j]`), with stages / exclude / files in `with`. */
export function preCommit(f: ConfigFile): GateFacts {
  const doc = f.yaml();
  const out = new Map<string, GateSetting>();
  const commands: CommandInfo[] = [];
  for (const k of ['exclude', 'files', 'default_stages', 'fail_fast']) {
    const v = getIn(doc.value, [k]);
    if (v !== undefined) set(out, k, v, doc.lineOf([k]));
  }
  const repos = getIn(doc.value, ['repos']);
  if (Array.isArray(repos)) {
    repos.forEach((repo, i) => {
      if (!isObject(repo)) return;
      const url = typeof repo.repo === 'string' ? repo.repo : `repos[${i}]`;
      const hooks = repo.hooks;
      if (!Array.isArray(hooks)) return;
      hooks.forEach((hook, j) => {
        if (!isObject(hook)) return;
        const id = typeof hook.id === 'string' ? hook.id : `hook${j}`;
        const entry = typeof hook.entry === 'string' ? hook.entry : '';
        const args = asList(hook.args).join(' ');
        const cmd: CommandInfo = {
          id: `${url}#${id}`,
          name: id,
          run: [entry || id, args].filter(Boolean).join(' '),
          purpose: hookPurpose(id, entry),
          line: doc.lineOf(['repos', i, 'hooks', j]),
          group: url,
        };
        const w: Record<string, string> = {};
        for (const k of ['stages', 'exclude', 'files', 'types']) {
          if (hook[k] !== undefined) w[k] = Array.isArray(hook[k]) ? asList(hook[k]).join(',') : String(hook[k]);
        }
        if (Object.keys(w).length > 0) cmd.with = w;
        commands.push(cmd);
      });
    });
  }
  const facts = makeFacts('pre-commit', out);
  facts.commands = commands;
  return facts;
}
