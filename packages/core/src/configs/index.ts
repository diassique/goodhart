import type { GateFacts, GateKind } from '../types.ts';
import { ConfigFile } from './file.ts';
import { biome } from './tools/biome.ts';
import { claudeSettings } from './tools/claude-settings.ts';
import { codecov } from './tools/codecov.ts';
import { coverage } from './tools/coverage.ts';
import { eslint } from './tools/eslint.ts';
import { flake8 } from './tools/flake8.ts';
import { githubActions } from './tools/gha.ts';
import { golangci } from './tools/golangci.ts';
import { goodhart } from './tools/goodhart.ts';
import { husky } from './tools/husky.ts';
import { jest } from './tools/jest.ts';
import { lefthook } from './tools/lefthook.ts';
import { makefile } from './tools/makefile.ts';
import { mypy } from './tools/mypy.ts';
import { nyc } from './tools/nyc.ts';
import { packageJson } from './tools/pkgjson.ts';
import { preCommit } from './tools/precommit.ts';
import { pylint } from './tools/pylint.ts';
import { pyright } from './tools/pyright.ts';
import { pytest } from './tools/pytest.ts';
import { ruff } from './tools/ruff.ts';
import { tox } from './tools/tox.ts';
import { tsconfig } from './tools/tsconfig.ts';
import { vitest } from './tools/vitest.ts';

type Adapter = (f: ConfigFile) => GateFacts | null;

const ADAPTERS: Record<GateKind, Adapter> = {
  tsconfig,
  eslint,
  biome,
  ruff,
  flake8,
  mypy,
  pyright,
  pylint,
  pytest,
  coverage,
  jest,
  vitest,
  nyc,
  codecov,
  golangci,
  'github-actions': githubActions,
  'pre-commit': preCommit,
  husky,
  lefthook,
  'package-json': packageJson,
  makefile,
  tox,
  'claude-settings': claudeSettings,
  goodhart,
};

export interface GateExtraction {
  gate: Partial<Record<GateKind, GateFacts>>;
  /** Kinds whose adapter failed (reported as warnings). */
  errors: Array<{ kind: GateKind; message: string }>;
  /** The file could not be parsed at all (syntax errors). */
  parseFailed: boolean;
}

/** Extracts GateFacts for every gate kind of a config file. */
export async function extractGates(path: string, text: string, kinds: GateKind[]): Promise<GateExtraction> {
  const file = new ConfigFile(path, text);
  await file.prepare();
  const gate: Partial<Record<GateKind, GateFacts>> = {};
  const errors: GateExtraction['errors'] = [];
  for (const kind of kinds) {
    try {
      const facts = ADAPTERS[kind](file);
      if (facts) gate[kind] = facts;
    } catch (e) {
      errors.push({ kind, message: e instanceof Error ? e.message : String(e) });
    }
  }
  let parseFailed = false;
  // Syntax errors make every finding of the file low-confidence: values may be missing, not removed.
  if (file.isJs()) parseFailed = file.js().errors > 0 && file.js().value === undefined;
  else if (file.isJson()) parseFailed = file.json().errors > 0;
  else if (file.isYaml()) parseFailed = file.yaml().errors > 0;
  else if (file.isToml()) parseFailed = file.toml().errors > 0;
  return { gate, errors, parseFailed };
}
