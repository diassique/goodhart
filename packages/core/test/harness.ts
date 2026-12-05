import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { MemoryChangeSource } from '../src/change/memory.ts';
import type { UserConfig } from '../src/config/schema.ts';
import { analyze } from '../src/engine.ts';
import type { Report } from '../src/types.ts';

export const FIXTURES = path.join(import.meta.dirname, 'fixtures');

function readTree(dir: string, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(full).isDirectory()) Object.assign(out, readTree(full, rel));
    else out[rel] = readFileSync(full, 'utf8');
  }
  return out;
}

export interface FixtureCase {
  dir: string;
  name: string;
  base: Record<string, string>;
  head: Record<string, string>;
  renames?: Record<string, string>;
  commitMessages?: string[];
  config?: UserConfig;
  expected: ExpectedFile;
}

export interface ExpectedFinding {
  ruleId: string;
  file: string;
  line?: number;
  severity?: string;
  confidence?: string;
  allowed?: boolean;
}

export interface ExpectedFile {
  findings: ExpectedFinding[];
  /** No other findings of the same rule(s) allowed (default true). */
  exact?: boolean;
  /** When false, findings of other rules are also compared exactly. */
  onlyRule?: boolean;
}

/** Builds a MemoryChangeSource from before/ and after/ folders. */
export function loadFixture(dir: string): FixtureCase {
  const base = readTree(path.join(dir, 'before'));
  const head = readTree(path.join(dir, 'after'));
  const fc: FixtureCase = {
    dir,
    name: path.basename(dir),
    base,
    head,
    expected: JSON.parse(readFileSync(path.join(dir, 'expected.json'), 'utf8')) as ExpectedFile,
  };
  const renames = path.join(dir, 'renames.json');
  if (existsSync(renames)) fc.renames = JSON.parse(readFileSync(renames, 'utf8')) as Record<string, string>;
  const commits = path.join(dir, 'commits.json');
  if (existsSync(commits)) fc.commitMessages = JSON.parse(readFileSync(commits, 'utf8')) as string[];
  const config = path.join(dir, 'config.json');
  if (existsSync(config)) fc.config = JSON.parse(readFileSync(config, 'utf8')) as UserConfig;
  return fc;
}

export async function runFixture(fc: FixtureCase, extra: Partial<UserConfig> = {}): Promise<Report> {
  const init: ConstructorParameters<typeof MemoryChangeSource>[0] = { base: fc.base, head: fc.head };
  if (fc.renames) init.renames = fc.renames;
  if (fc.commitMessages) init.commitMessages = fc.commitMessages;
  const source = new MemoryChangeSource(init);
  return analyze({ source, config: { preset: 'strict', minConfidence: 'low', ...fc.config, ...extra }, today: '2026-12-05' });
}

/** Lists fixture case directories for a rule id. */
export function fixtureDirs(ruleId: string): string[] {
  const dir = path.join(FIXTURES, 'rules', ...ruleId.split('/'));
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => statSync(path.join(dir, n)).isDirectory())
    .sort()
    .map((n) => path.join(dir, n));
}
