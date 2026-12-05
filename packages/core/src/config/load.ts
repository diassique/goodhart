import { parse as parseYamlText } from 'yaml';
import { GoodhartError } from '../errors.ts';
import type { Confidence, ReportWarning, Rule, Severity } from '../types.ts';
import { effectiveStatus } from './presets.ts';
import { type AllowEntry, type ParsedUserConfig, type UserConfig, userConfigSchema } from './schema.ts';

export const CONFIG_FILES = ['.goodhart.yml', '.goodhart.yaml', 'goodhart.config.json'];

export interface RuleSettings {
  enabled: boolean;
  severity?: Severity;
  options: unknown;
}

export interface ResolvedConfig {
  path?: string;
  preset: 'recommended' | 'strict' | 'all';
  failOn: Severity | 'none';
  minConfidence: Confidence;
  rules: Map<string, RuleSettings>;
  tests: string[];
  ignore: string[];
  helpers: Record<'python' | 'javascript' | 'go', string[]>;
  allow: AllowEntry[];
  hook: { blockOn: 'high' | 'medium'; maxBlocksPerSession: number; timeoutMs: number; protocol: 'json' | 'exit2' };
  source: 'head' | 'base';
  raw: ParsedUserConfig;
  warnings: ReportWarning[];
}

interface SchemaIssues {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string; code?: string }>;
}

function formatZodError(err: SchemaIssues, file: string): string {
  const lines = err.issues.map((i) => {
    const at = i.path.length > 0 ? i.path.map(String).join('.') : '(root)';
    if (i.code === 'unrecognized_keys') {
      const keys = (i as { keys?: string[] }).keys ?? [];
      return `${keys.map((k) => (i.path.length > 0 ? `${at}.${k}` : k)).join(', ')}: unknown key`;
    }
    return `${at}: ${i.message}`;
  });
  return `Invalid ${file}:\n  ${lines.join('\n  ')}`;
}

/** Parses config text (YAML or JSON). Throws GoodhartError('CONFIG'). */
export function parseConfigText(text: string, file: string): unknown {
  try {
    if (file.endsWith('.json')) return JSON.parse(text);
    return parseYamlText(text) ?? {};
  } catch (e) {
    throw new GoodhartError('CONFIG', `Cannot parse ${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Validates a raw config object against the schema and the rule registry. */
export function validateConfig(raw: unknown, file: string, rules: ReadonlyArray<Rule>): ParsedUserConfig {
  const result = userConfigSchema.safeParse(raw ?? {});
  if (!result.success) throw new GoodhartError('CONFIG', formatZodError(result.error, file));
  const cfg = result.data;
  const ids = new Set(rules.map((r) => r.id));
  for (const [id, setting] of Object.entries(cfg.rules ?? {})) {
    if (!ids.has(id)) throw new GoodhartError('CONFIG', `Invalid ${file}:\n  rules.${id}: unknown rule id (see: goodhart rules)`);
    const rule = rules.find((r) => r.id === id);
    if (typeof setting === 'object' && setting.options !== undefined && rule?.optionsSchema) {
      const r = rule.optionsSchema.safeParse(setting.options);
      if (!r.success) throw new GoodhartError('CONFIG', formatZodError(r.error, `${file} (rules.${id}.options)`));
    }
  }
  for (const [i, entry] of (cfg.allow ?? []).entries()) {
    if (entry.rule === '*') throw new GoodhartError('CONFIG', `Invalid ${file}:\n  allow.${i}.rule: a bare "*" is not allowed`);
    const id = entry.rule;
    if (!id.endsWith('/*') && !ids.has(id)) throw new GoodhartError('CONFIG', `Invalid ${file}:\n  allow.${i}.rule: unknown rule id ${id}`);
  }
  return cfg;
}

export interface ResolveOptions {
  path?: string;
  source?: 'head' | 'base';
  /** CLI `--fail-on` / GOODHART_FAIL_ON. */
  failOn?: Severity | 'none';
  minConfidence?: Confidence;
  /** CLI `--rule id=level`. */
  ruleOverrides?: Record<string, 'off' | Severity>;
  /** For `until` checks (YYYY-MM-DD). */
  today?: string;
}

/** Applies presets, defaults and overrides. */
export function resolveConfig(cfg: ParsedUserConfig, rules: ReadonlyArray<Rule>, opts: ResolveOptions = {}): ResolvedConfig {
  const preset = cfg.preset ?? 'recommended';
  const warnings: ReportWarning[] = [];
  const ruleMap = new Map<string, RuleSettings>();
  for (const rule of rules) {
    const status = effectiveStatus(rule);
    const enabledByPreset = preset !== 'recommended' || status === 'stable';
    const setting = cfg.rules?.[rule.id];
    const override = opts.ruleOverrides?.[rule.id];
    let enabled = enabledByPreset;
    let severity: Severity | undefined;
    let options: unknown;
    const level = override ?? (typeof setting === 'string' ? setting : setting?.severity);
    if (level === 'off') enabled = false;
    else if (level) {
      enabled = true;
      severity = level;
    }
    if (typeof setting === 'object' && setting.options !== undefined) options = setting.options;
    if (rule.optionsSchema) {
      const parsed = rule.optionsSchema.safeParse(options ?? {});
      options = parsed.success ? parsed.data : {};
    }
    const rs: RuleSettings = { enabled, options };
    if (severity) rs.severity = severity;
    ruleMap.set(rule.id, rs);
  }
  for (const id of Object.keys(opts.ruleOverrides ?? {})) {
    if (!ruleMap.has(id)) throw new GoodhartError('USAGE', `Unknown rule id in --rule: ${id}`);
  }
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const allow = (cfg.allow ?? []).filter((e) => {
    if (e.until && e.until < today) {
      warnings.push({
        code: 'allow-expired',
        message: `Allow entry for ${e.rule}${e.path ? ` (${e.path})` : ''} expired on ${e.until} and is ignored`,
      });
      return false;
    }
    return true;
  });
  const minConfidence = opts.minConfidence ?? cfg.minConfidence ?? (preset === 'recommended' ? 'medium' : 'low');
  const resolved: ResolvedConfig = {
    preset,
    failOn: opts.failOn ?? cfg.failOn ?? 'high',
    minConfidence,
    rules: ruleMap,
    tests: cfg.paths?.tests ?? [],
    ignore: cfg.paths?.ignore ?? [],
    helpers: {
      python: cfg.assertionHelpers?.python ?? [],
      javascript: cfg.assertionHelpers?.javascript ?? [],
      go: cfg.assertionHelpers?.go ?? [],
    },
    allow,
    hook: {
      blockOn: cfg.hook?.blockOn ?? 'high',
      maxBlocksPerSession: cfg.hook?.maxBlocksPerSession ?? 3,
      timeoutMs: cfg.hook?.timeoutMs ?? 10_000,
      protocol: cfg.hook?.protocol ?? 'json',
    },
    source: opts.source ?? 'head',
    raw: cfg,
    warnings,
  };
  if (opts.path) resolved.path = opts.path;
  return resolved;
}

export function isUserConfigObject(v: unknown): v is UserConfig {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
