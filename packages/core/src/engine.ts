import { readFile } from 'node:fs/promises';
import path from 'node:path';
import picomatch from 'picomatch';
import { type AllowHints, applyAllows, countNewAllowComments } from './allow/apply.ts';
import { GitChangeSource, type GitChangeSourceOptions } from './change/git.ts';
import { Classifier } from './classify/classify.ts';
import { goodhartConfigWeakenings } from './config/compare.ts';
import { CONFIG_FILES, parseConfigText, type ResolvedConfig, resolveConfig, validateConfig } from './config/load.ts';
import type { UserConfig } from './config/schema.ts';
import { extractGates } from './configs/index.ts';
import { GoodhartError } from './errors.ts';
import { fingerprint } from './fingerprint.ts';
import { parseAllowTrailers } from './git/trailers.ts';
import { type ExtractedFacts, HELPER_PREFIX, resolveHelpers } from './lang/common.ts';
import { extractFacts } from './lang/index.ts';
import { matchAssertions } from './match/assertions.ts';
import { type FileTestMatch, matchAllTests } from './match/tests.ts';
import { RULES } from './rules/index.ts';
import { computeScore } from './score.ts';
import { computeChangedSymbols } from './symbols/changed-symbols.ts';
import { buildTestLiteralIndex } from './symbols/test-literals.ts';
import type {
  AssertionPair,
  ChangeSource,
  Confidence,
  DiffRule,
  DiffRuleContext,
  FileChange,
  FileRule,
  FileVersion,
  Finding,
  FindingInput,
  Language,
  RawChange,
  Report,
  ReportWarning,
  Rule,
  RuleContext,
  Severity,
  TestPair,
} from './types.ts';
import { CONFIDENCE_RANK, compareStrings, SEVERITY_RANK } from './util/sort.ts';
import { decodeFile } from './util/text.ts';
import { docsUrl, VERSION } from './version.ts';

export interface AnalyzeOptions {
  cwd?: string;
  /** Like the positional CLI argument. */
  base?: string;
  /** undefined = WORKTREE; 'INDEX' = staged; otherwise a ref. */
  head?: string;
  staged?: boolean;
  committed?: boolean;
  mergeBase?: boolean;
  /** Path | false (no config) | config object. */
  config?: string | false | UserConfig;
  include?: string[];
  exclude?: string[];
  /** Own change source (bench, tests). */
  source?: ChangeSource;
  failOn?: Severity | 'none';
  minConfidence?: Confidence;
  ruleOverrides?: Record<string, 'off' | Severity>;
  /** Rules to skip entirely (hook mode trims cross-file rules). */
  skipRules?: string[];
  /** YYYY-MM-DD for allow `until` checks (tests). */
  today?: string;
  /** Debug callback for stage timings and skipped files. */
  debug?: (message: string) => void;
  /** Receives the effective config once it is loaded (the hook reads `hook.*` from it). */
  onConfig?: (config: ResolvedConfig) => void;
}

const JS_FAMILY: Record<Language, 'python' | 'javascript' | 'go'> = {
  python: 'python',
  javascript: 'javascript',
  typescript: 'javascript',
  tsx: 'javascript',
  go: 'go',
};

interface ConfigLoad {
  config: ResolvedConfig;
}

async function readText(source: ChangeSource, side: 'base' | 'head', p: string): Promise<string | undefined> {
  if (!source.readFile) return undefined;
  const bytes = await source.readFile(side, p);
  if (!bytes) return undefined;
  const d = decodeFile(bytes, p);
  return d.kind === 'text' ? d.text : undefined;
}

/** Loads the head config, falling back to the base config if the head one is weaker. */
async function loadConfig(source: ChangeSource, opts: AnalyzeOptions, root: string | undefined): Promise<ConfigLoad> {
  const resolveOpts = {
    ...(opts.failOn ? { failOn: opts.failOn } : {}),
    ...(opts.minConfidence ? { minConfidence: opts.minConfidence } : {}),
    ...(opts.ruleOverrides ? { ruleOverrides: opts.ruleOverrides } : {}),
    ...(opts.today ? { today: opts.today } : {}),
  };
  if (opts.config === false) return { config: resolveConfig(validateConfig({}, 'config', RULES), RULES, resolveOpts) };
  if (typeof opts.config === 'object') {
    return { config: resolveConfig(validateConfig(opts.config, 'config', RULES), RULES, resolveOpts) };
  }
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
          return { config: { ...resolveConfig(raw, RULES, { ...resolveOpts, path: name, source: 'base' }), path: name } };
        }
      }
    }
  }
  if (headText === undefined || relPath === undefined) {
    return { config: resolveConfig(validateConfig({}, 'config', RULES), RULES, resolveOpts) };
  }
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
        return { config: cfg };
      }
    } catch {
      // An invalid base config cannot be used as a fallback.
    }
  }
  return { config: resolveConfig(headCfg, RULES, { ...resolveOpts, path: relPath, source: 'head' }) };
}

function appliesTo(rule: Rule, c: FileChange): boolean {
  const a = rule.appliesTo;
  if (!a.roles.includes(c.classification.role)) return false;
  if (a.statuses && !a.statuses.includes(c.status)) return false;
  if (a.languages && (!c.classification.language || !a.languages.includes(c.classification.language))) return false;
  if (a.gateKinds && !a.gateKinds.some((k) => c.classification.gateKinds.includes(k))) return false;
  return true;
}

function sortFindings(list: Finding[]): Finding[] {
  return list.sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence] ||
      compareStrings(a.file, b.file) ||
      (a.line ?? 0) - (b.line ?? 0) ||
      compareStrings(a.ruleId, b.ruleId) ||
      compareStrings(a.fingerprint, b.fingerprint),
  );
}

/** Runs the whole pipeline. Never writes to stdout/stderr and never exits. */
export async function analyze(opts: AnalyzeOptions = {}): Promise<Report> {
  const t0 = performance.now();
  const debug = opts.debug ?? (() => {});
  const stage = (name: string, since: number) => debug(`${name}: ${(performance.now() - since).toFixed(1)}ms`);
  let source = opts.source;
  let root: string | undefined;
  if (!source) {
    const gitOpts: GitChangeSourceOptions = { cwd: opts.cwd ?? process.cwd() };
    if (opts.base !== undefined) gitOpts.base = opts.base;
    if (opts.head !== undefined) gitOpts.head = opts.head;
    if (opts.staged !== undefined) gitOpts.staged = opts.staged;
    if (opts.committed !== undefined) gitOpts.committed = opts.committed;
    if (opts.mergeBase !== undefined) gitOpts.mergeBase = opts.mergeBase;
    const gs = await GitChangeSource.create(gitOpts);
    source = gs;
    root = gs.root;
  }
  const tConfig = performance.now();
  const { config } = await loadConfig(source, opts, root);
  opts.onConfig?.(config);
  stage('config', tConfig);
  const warnings: ReportWarning[] = [...(source.warnings?.() ?? []), ...config.warnings];
  const classifier = new Classifier({
    tests: config.tests,
    ignore: [...config.ignore, ...(opts.exclude ?? [])],
    include: opts.include ?? [],
  });

  const tList = performance.now();
  const raw = await source.listChanges();
  stage('list changes', tList);
  const relevant: Array<{ change: RawChange; pc: ReturnType<Classifier['classifyPath']> }> = [];
  for (const change of raw) {
    const pc = classifier.classifyPath(change.path);
    if (!classifier.needsContent(pc)) {
      debug(`skip ${change.path}: ${pc.ignored ? 'ignored' : 'unsupported file type'}`);
      continue;
    }
    relevant.push({ change, pc });
  }
  if (source instanceof GitChangeSource) await source.prefetch(relevant.map((r) => r.change));

  const tParse = performance.now();
  const changes: FileChange[] = [];
  let filesSkipped = 0;
  const extracted = new Map<FileChange, { base?: ExtractedFacts; head?: ExtractedFacts }>();
  const allowsAddedByFile = new Map<string, number>();
  for (const { change, pc } of relevant) {
    try {
      const texts: { base?: string; head?: string } = {};
      let skip = false;
      for (const side of ['base', 'head'] as const) {
        const bytes = await source.read(side, change);
        if (!bytes) continue;
        const d = decodeFile(bytes, change.path);
        if (d.kind === 'binary') {
          skip = true;
          debug(`skip ${change.path}: binary`);
          break;
        }
        if (d.kind === 'too-large') {
          skip = true;
          warnings.push({ code: 'file-too-large', message: `File larger than 1 MiB skipped (${d.size} bytes)`, file: change.path });
          break;
        }
        if (d.warning) warnings.push(d.warning);
        texts[side] = d.text;
      }
      if (skip) {
        filesSkipped++;
        continue;
      }
      const classification = classifier.classify(change.path, texts, pc);
      if (classification.role === 'other') continue;
      const lines = await source.changedLines(change);
      const fc: FileChange = { ...change, classification, changedLines: lines };
      const ex: { base?: ExtractedFacts; head?: ExtractedFacts } = {};
      for (const side of ['base', 'head'] as const) {
        const text = texts[side];
        if (text === undefined) continue;
        const p = side === 'base' ? (change.oldPath ?? change.path) : change.path;
        const version: FileVersion = { path: p, text, parseErrorRatio: 0 };
        const lang = classification.language;
        if (lang && classification.role !== 'gate-config' && classification.role !== 'snapshot') {
          const helperGlobs = config.helpers[JS_FAMILY[lang]];
          const isUserHelper = helperGlobs.length > 0 ? picomatch(helperGlobs) : () => false;
          const r = await extractFacts(lang, text, { path: change.path, role: classification.role, isUserHelper });
          version.facts = r.facts;
          version.parseErrorRatio = r.parseErrorRatio;
          ex[side] = r.facts;
        }
        if (classification.gateKinds.length > 0) {
          const g = await extractGates(p, text, classification.gateKinds);
          version.gate = g.gate;
          for (const e of g.errors) warnings.push({ code: 'config-parse', message: `${e.kind}: ${e.message}`, file: p });
          if (g.parseFailed) version.parseErrorRatio = 1;
        }
        fc[side] = version;
      }
      if (fc.classification.role === 'test') {
        const hasTests = (fc.base?.facts?.tests.length ?? 0) + (fc.head?.facts?.tests.length ?? 0) > 0;
        if (!hasTests) fc.classification = { ...fc.classification, role: 'test-support' };
      }
      allowsAddedByFile.set(fc.path, countNewAllowComments(texts.base, texts.head));
      extracted.set(fc, ex);
      changes.push(fc);
    } catch (e) {
      filesSkipped++;
      warnings.push({
        code: 'file-error',
        message: `Could not analyze file: ${e instanceof Error ? e.message : String(e)}`,
        file: change.path,
      });
    }
  }
  stage('parse + facts', tParse);

  // Assertion helpers.
  const autoHelpers = new Map<'python' | 'javascript' | 'go', Set<string>>();
  for (const c of changes) {
    if (c.classification.role !== 'test' && c.classification.role !== 'test-support') continue;
    const fam = c.classification.language ? JS_FAMILY[c.classification.language] : undefined;
    if (!fam) continue;
    const set = autoHelpers.get(fam) ?? new Set<string>();
    for (const side of ['base', 'head'] as const) {
      for (const fn of c[side]?.facts?.functions ?? []) if (fn.hasAssertions && HELPER_PREFIX.test(fn.name)) set.add(fn.name);
    }
    autoHelpers.set(fam, set);
  }
  for (const [c, ex] of extracted) {
    const fam = c.classification.language ? JS_FAMILY[c.classification.language] : undefined;
    if (!fam) continue;
    const globs = config.helpers[fam];
    const user = globs.length > 0 ? picomatch(globs) : () => false;
    const auto = autoHelpers.get(fam) ?? new Set();
    for (const facts of [ex.base, ex.head]) if (facts) resolveHelpers(facts, (n) => user(n) || auto.has(n));
  }

  const tRules = performance.now();
  const matches = matchAllTests(changes);
  const symbols = computeChangedSymbols(changes);
  const testLiterals = buildTestLiteralIndex(changes);
  const knownTests = [
    ...new Set(changes.filter((c) => c.classification.role === 'test').flatMap((c) => [c.path, ...(c.oldPath ? [c.oldPath] : [])])),
  ].sort();
  const knownSources = [
    ...new Set(changes.filter((c) => c.classification.role === 'source').flatMap((c) => [c.path, ...(c.oldPath ? [c.oldPath] : [])])),
  ].sort();
  const ruleMeta = RULES.map((r) => ({ id: r.id, defaultSeverity: r.defaultSeverity, status: r.status }));
  const raws: Array<{ rule: Rule; file: string; input: FindingInput }> = [];
  const empty: FileTestMatch = { matched: [], removed: [], added: [], collapsed: [], movedOut: [] };

  const fileContext = (rule: FileRule, change: FileChange): RuleContext => {
    const m = matches.get(change) ?? empty;
    const assertionCache = new Map<TestPair, AssertionPair[]>();
    const settings = config.rules.get(rule.id);
    return {
      change,
      changes,
      changedSymbols: symbols.names,
      testLiterals,
      options: settings?.options ?? {},
      rules: ruleMeta,
      symbolLocation: (name) => symbols.locations.get(name),
      matchedTests: () => m.matched,
      removedTests: () => m.removed,
      addedTests: () => m.added,
      collapsedTests: () => m.collapsed.map((x) => x.base),
      movedTests: () => m.movedOut,
      matchedAssertions: (pair) => {
        let r = assertionCache.get(pair);
        if (!r) {
          r = matchAssertions(pair);
          assertionCache.set(pair, r);
        }
        return r;
      },
      gate: (kind) => {
        const out: ReturnType<RuleContext['gate']> = {};
        const b = change.base?.gate?.[kind];
        const h = change.head?.gate?.[kind];
        if (b) out.base = b;
        if (h) out.head = h;
        return out;
      },
      knownTestFiles: () => knownTests,
      knownSourceFiles: () => knownSources,
      report: (input) => raws.push({ rule, file: change.path, input }),
    };
  };
  const diffContext = (rule: DiffRule): DiffRuleContext => ({
    changes,
    options: config.rules.get(rule.id)?.options ?? {},
    rules: ruleMeta,
    report: ({ file, ...input }) => raws.push({ rule, file, input }),
  });
  const run = (rule: Rule, check: () => void, file?: string) => {
    try {
      check();
    } catch (e) {
      warnings.push({
        code: 'rule-error',
        message: `${rule.id} failed: ${e instanceof Error ? e.message : String(e)}`,
        ...(file ? { file } : {}),
      });
    }
  };

  const skip = new Set(opts.skipRules ?? []);
  for (const rule of RULES) {
    if (!config.rules.get(rule.id)?.enabled || skip.has(rule.id)) continue;
    if (rule.scope === 'diff') {
      if (changes.length > 0) run(rule, () => rule.check(diffContext(rule)));
      continue;
    }
    for (const change of changes) {
      if (appliesTo(rule, change)) run(rule, () => rule.check(fileContext(rule, change)), change.path);
    }
  }
  stage('rules', tRules);

  // Findings.
  const parseWarned = new Set<string>();
  const hints = new Map<Finding, AllowHints>();
  const all: Finding[] = [];
  const byPath = new Map(changes.map((c) => [c.path, c]));
  for (const { rule, file, input } of raws) {
    const fc = byPath.get(file);
    const version = input.side === 'base' ? fc?.base : fc?.head;
    let confidence = input.confidence;
    if ((version?.parseErrorRatio ?? 0) > 0.05) {
      confidence = 'low';
      if (!parseWarned.has(file)) {
        parseWarned.add(file);
        warnings.push({ code: 'parse-errors', message: 'Syntax errors in this file; its findings have low confidence', file });
      }
    }
    const configured = config.rules.get(rule.id)?.severity;
    const f: Finding = {
      ruleId: rule.id,
      category: rule.category,
      severity: configured ?? input.severity ?? rule.defaultSeverity,
      confidence,
      file,
      side: input.side,
      title: input.title,
      fingerprint: '',
      docsUrl: docsUrl(rule.id),
    };
    if (input.line !== undefined) f.line = input.line;
    if (input.endLine !== undefined) f.endLine = input.endLine;
    if (input.message) f.message = input.message;
    if (input.evidence && (input.evidence.before !== undefined || input.evidence.after !== undefined)) f.evidence = input.evidence;
    if (input.related && input.related.length > 0) f.related = input.related;
    if (input.subject !== undefined) f.subject = input.subject;
    f.fingerprint = fingerprint(f);
    const h: AllowHints = {};
    if (input.allowLines) h.allowLines = input.allowLines;
    if (input.allowName) h.allowName = input.allowName;
    hints.set(f, h);
    all.push(f);
  }
  // Deduplicate identical findings (same fingerprint and line).
  const seen = new Set<string>();
  const unique = all.filter((f) => {
    const k = `${f.fingerprint}:${f.line ?? ''}:${f.side}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const trailers = parseAllowTrailers(await source.commitMessages());
  const headTexts = new Map(changes.map((c) => [c.path, c.head?.text]));
  const forbidden = new Set(RULES.filter((r) => r.allowableByComment === false).map((r) => r.id));
  applyAllows(unique, hints, {
    headText: (file) => headTexts.get(file),
    config: config.allow,
    ...(config.path ? { configPath: config.path } : {}),
    trailers,
    commentForbidden: (id) => forbidden.has(id),
  });

  const allowed = sortFindings(unique.filter((f) => f.allowed));
  const active = unique.filter((f) => !f.allowed);
  const minRank = CONFIDENCE_RANK[config.minConfidence];
  const shown = sortFindings(active.filter((f) => CONFIDENCE_RANK[f.confidence] >= minRank));
  const hiddenCount = active.length - shown.length;
  const { score, grade } = computeScore(shown);
  const counts = { high: 0, medium: 0, low: 0 };
  for (const f of shown) counts[f.severity]++;
  const failOn = config.failOn;
  const failed = failOn !== 'none' && shown.some((f) => SEVERITY_RANK[f.severity] >= SEVERITY_RANK[failOn]);
  const d = source.describe();
  const range: Report['range'] = { base: d.base, head: d.head, mode: d.mode };
  if (d.mergeBase) range.mergeBase = d.mergeBase;
  const reportConfig: Report['config'] = { preset: config.preset, failOn, minConfidence: config.minConfidence, source: config.source };
  if (config.path) reportConfig.path = config.path;
  return {
    schemaVersion: 1,
    tool: { name: 'goodhart', version: VERSION },
    range,
    config: reportConfig,
    summary: {
      grade,
      score,
      counts,
      allowed: allowed.length,
      allowsAdded: [...allowsAddedByFile.values()].reduce((a, b) => a + b, 0),
      filesChanged: raw.length,
      filesAnalyzed: changes.length,
      filesSkipped,
      durationMs: Math.round(performance.now() - t0),
      failed,
    },
    findings: shown,
    allowedFindings: allowed,
    hiddenCount,
    warnings: dedupeWarnings(warnings),
  };
}

function dedupeWarnings(list: ReportWarning[]): ReportWarning[] {
  const seen = new Set<string>();
  const out: ReportWarning[] = [];
  for (const w of list) {
    const k = `${w.code}\0${w.file ?? ''}\0${w.message}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(w);
  }
  return out.sort(
    (a, b) => compareStrings(a.file ?? '', b.file ?? '') || compareStrings(a.code, b.code) || compareStrings(a.message, b.message),
  );
}
