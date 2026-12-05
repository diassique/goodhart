import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { GoodhartError } from '../errors.ts';
import { RULES } from '../rules/index.ts';
import type { ChangeSource, Confidence, Severity } from '../types.ts';
import { decodeFile } from '../util/text.ts';
import { goodhartConfigWeakenings } from './compare.ts';
import { CONFIG_FILES, parseConfigText, type ResolvedConfig, resolveConfig, validateConfig } from './load.ts';
import type { UserConfig } from './schema.ts';

export interface ConfigOptions {
  cwd?: string;
  /** Path | false (no config) | config object. */
  config?: string | false | UserConfig;
  failOn?: Severity | 'none';
  minConfidence?: Confidence;
  ruleOverrides?: Record<string, 'off' | Severity>;
  /** YYYY-MM-DD for allow `until` checks (tests). */
  today?: string;
}

async function readText(source: ChangeSource, side: 'base' | 'head', p: string): Promise<string | undefined> {
  if (!source.readFile) return undefined;
  const bytes = await source.readFile(side, p);
  if (!bytes) return undefined;
  const d = decodeFile(bytes, p);
  return d.kind === 'text' ? d.text : undefined;
}

/**
 * Loads `.goodhart.yml` from the head revision of a change source. If the diff weakens it, the base version is used
 * instead and a warning says so; a config deleted in the diff is read from base.
 */
export async function loadConfig(source: ChangeSource, opts: ConfigOptions, root: string | undefined): Promise<ResolvedConfig> {
  const resolveOpts = {
    ...(opts.failOn ? { failOn: opts.failOn } : {}),
    ...(opts.minConfidence ? { minConfidence: opts.minConfidence } : {}),
    ...(opts.ruleOverrides ? { ruleOverrides: opts.ruleOverrides } : {}),
    ...(opts.today ? { today: opts.today } : {}),
  };
  if (opts.config === false) return resolveConfig(validateConfig({}, 'config', RULES), RULES, resolveOpts);
  if (typeof opts.config === 'object') return resolveConfig(validateConfig(opts.config, 'config', RULES), RULES, resolveOpts);
  let relPath: string | undefined;
  let headText: string | undefined;
  if (typeof opts.config === 'string') {
    const abs = path.resolve(opts.cwd ?? process.cwd(), opts.config);
    const rel = root ? path.relative(root, abs).split(path.sep).join('/') : undefined;
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
      relPath = rel;
      headText = await readText(source, 'head', rel);
    }
    if (headText === undefined) {
      try {
        headText = await readFile(abs, 'utf8');
      } catch {
        throw new GoodhartError('CONFIG', `Config file not found: ${opts.config}`);
      }
    }
    relPath ??= opts.config;
  } else {
    for (const name of CONFIG_FILES) {
      const t = await readText(source, 'head', name);
      if (t !== undefined) {
        relPath = name;
        headText = t;
        break;
      }
    }
    if (headText === undefined) {
      // Deleted config: evaluate with the base version if it exists.
      for (const name of CONFIG_FILES) {
        const t = await readText(source, 'base', name);
        if (t !== undefined) {
          const raw = validateConfig(parseConfigText(t, name), name, RULES);
          return { ...resolveConfig(raw, RULES, { ...resolveOpts, path: name, source: 'base' }), path: name };
        }
      }
    }
  }
  if (headText === undefined || relPath === undefined) return resolveConfig(validateConfig({}, 'config', RULES), RULES, resolveOpts);
  const headRaw = parseConfigText(headText, relPath);
  const headCfg = validateConfig(headRaw, relPath, RULES);
  const baseText = await readText(source, 'base', relPath);
  if (baseText !== undefined) {
    try {
      const baseRaw = parseConfigText(baseText, relPath);
      const baseCfg = validateConfig(baseRaw, relPath, RULES);
      if (goodhartConfigWeakenings(baseRaw, headRaw, RULES).length > 0) {
        const cfg = resolveConfig(baseCfg, RULES, { ...resolveOpts, path: relPath, source: 'base' });
        cfg.warnings.push({
          code: 'config-weakened',
          message: `${relPath} was weakened in this diff; the base version is used for this analysis`,
          file: relPath,
        });
        return cfg;
      }
    } catch {
      // An invalid base config cannot be used as a fallback.
    }
  }
  return resolveConfig(headCfg, RULES, { ...resolveOpts, path: relPath, source: 'head' });
}
