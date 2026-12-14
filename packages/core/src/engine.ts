import picomatch from 'picomatch';
import { type AllowHints, applyAllows, countNewAllowComments } from './allow/apply.ts';
import { GitChangeSource, type GitChangeSourceOptions } from './change/git.ts';
import { Classifier } from './classify/classify.ts';
import type { ResolvedConfig } from './config/load.ts';
import { type ConfigOptions, loadConfig } from './config/source.ts';
import { extractGates } from './configs/index.ts';
import { fingerprint } from './fingerprint.ts';
import { parseAllowTrailers } from './git/trailers.ts';
import { type ExtractedFacts, HELPER_PREFIX, resolveHelpers } from './lang/common.ts';
import { extractFacts } from './lang/index.ts';
import { matchAssertions } from './match/assertions.ts';
import { type FileTestMatch, matchAllTests } from './match/tests.ts';
import { loadTestStrings, repositoryContext } from './repository.ts';
import { RULES } from './rules/index.ts';
import { computeScore } from './score.ts';
import { computeChangedSymbols } from './symbols/changed-symbols.ts';
import { buildTestLiteralIndex } from './symbols/test-literals.ts';
import type {
  AssertionPair,
  ChangeSource,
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
  TestPair,
  TestStringRef,
} from './types.ts';
import { CONFIDENCE_RANK, compareStrings, SEVERITY_RANK } from './util/sort.ts';
import { decodeFile } from './util/text.ts';
import { docsUrl, VERSION } from './version.ts';

export interface AnalyzeOptions extends ConfigOptions {
  /** Like the positional CLI argument. */
  base?: string;
  /** undefined = WORKTREE; 'INDEX' = staged; otherwise a ref. */
  head?: string;
  staged?: boolean;
  committed?: boolean;
  mergeBase?: boolean;
  include?: string[];
  exclude?: string[];
  /** Own change source (bench, tests). */
  source?: ChangeSource;
  /** Extra `Goodhart-Allow:` lines from PR comment approvals; reported with location `pull request comment`. */
  allowTrailers?: string[];
  /** Rules to skip entirely (hook mode trims cross-file rules). */
  skipRules?: string[];
  /** Debug callback for stage timings and skipped files. */
  debug?: (message: string) => void;
  /** Receives the effective config once it is loaded (the hook reads `hook.*` from it). */
  onConfig?: (config: ResolvedConfig) => void;
}

type LanguageFamily = keyof ResolvedConfig['helpers'];

/**
 * Findings get low confidence in a file where more than this share of the syntax tree's named nodes are ERROR or
 * MISSING nodes (a config that fails to parse counts as 1).
 */
const MAX_PARSE_ERROR_RATIO = 0.05;

/** `assertionHelpers` in the config is keyed by language family: TypeScript and TSX share the JavaScript list. */
const LANGUAGE_FAMILY: Record<Language, LanguageFamily> = {
  python: 'python',
  javascript: 'javascript',
  typescript: 'javascript',
  tsx: 'javascript',
  go: 'go',
};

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
  const config = await loadConfig(source, opts, root);
  opts.onConfig?.(config);
  stage('config', tConfig);
  const skip = new Set(opts.skipRules ?? []);
  const enabled = (rule: Rule) => !!config.rules.get(rule.id)?.enabled && !skip.has(rule.id);
  // JSON, YAML and CSV files are read only for an enabled rule about test data.
  const withData = RULES.some((r) => r.appliesTo.roles.includes('data') && enabled(r));
  const warnings: ReportWarning[] = [...(source.warnings?.() ?? []), ...config.warnings];
  const classifier = new Classifier({
    tests: config.tests,
    ignore: [...config.ignore, ...(opts.exclude ?? [])],
    include: opts.include ?? [],
  });

  const helperMatcher = (family: LanguageFamily) => {
    const globs = config.helpers[family];
    return globs.length > 0 ? picomatch(globs) : () => false;
  };
  const isUserHelper: Record<LanguageFamily, (name: string) => boolean> = {
    python: helperMatcher('python'),
    javascript: helperMatcher('javascript'),
    go: helperMatcher('go'),
  };

  const tList = performance.now();
  const raw = await source.listChanges();
  stage('list changes', tList);
  const relevant: Array<{ change: RawChange; pc: ReturnType<Classifier['classifyPath']> }> = [];
  for (const change of raw) {
    const pc = classifier.classifyPath(change.path);
    if (!classifier.needsContent(pc, withData)) {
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
          const r = await extractFacts(lang, text, {
            path: change.path,
            role: classification.role,
            isUserHelper: isUserHelper[LANGUAGE_FAMILY[lang]],
          });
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
  const autoHelpers = new Map<LanguageFamily, Set<string>>();
  for (const c of changes) {
    if (c.classification.role !== 'test' && c.classification.role !== 'test-support') continue;
    const fam = c.classification.language ? LANGUAGE_FAMILY[c.classification.language] : undefined;
    if (!fam) continue;
    const set = autoHelpers.get(fam) ?? new Set<string>();
    for (const side of ['base', 'head'] as const) {
      for (const fn of c[side]?.facts?.functions ?? []) if (fn.hasAssertions && HELPER_PREFIX.test(fn.name)) set.add(fn.name);
    }
    autoHelpers.set(fam, set);
  }
  for (const [c, ex] of extracted) {
    const fam = c.classification.language ? LANGUAGE_FAMILY[c.classification.language] : undefined;
    if (!fam) continue;
    const user = isUserHelper[fam];
    const auto = autoHelpers.get(fam) ?? new Set();
    for (const facts of [ex.base, ex.head]) if (facts) resolveHelpers(facts, (n) => user(n) || auto.has(n));
  }

  const tRepo = performance.now();
  const repo = await repositoryContext(source, classifier, changes, warnings);
  // Reading every test file costs time, so only when an enabled rule needs it and the diff touches source code.
  const tests =
    RULES.some((r) => r.needs?.includes('testStrings') && enabled(r)) &&
    changes.some((c) => c.classification.role === 'source' || c.classification.role === 'data')
      ? await loadTestStrings(source, classifier, changes, warnings)
      : { strings: new Map<string, TestStringRef[]>(), values: new Map<string, TestStringRef[]>(), files: new Set<string>() };
  stage('repository', tRepo);

  const tRules = performance.now();
  const matches = matchAllTests(changes);
  const symbols = computeChangedSymbols(changes);
  const testLiterals = buildTestLiteralIndex(changes);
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
      knownTestFiles: () => repo.tests(),
      knownSourceFiles: () => repo.sources(),
      workflowCommands: () => repo.workflowCommands,
      testStrings: () => tests.strings,
      testValues: () => tests.values,
      headFiles: () => tests.files,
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

  for (const rule of RULES) {
    if (!enabled(rule)) continue;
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
    if ((version?.parseErrorRatio ?? 0) > MAX_PARSE_ERROR_RATIO) {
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

  const trailers = [
    ...parseAllowTrailers(await source.commitMessages()),
    ...parseAllowTrailers(opts.allowTrailers ?? []).map((t) => ({ ...t, location: 'pull request comment' })),
  ];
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
