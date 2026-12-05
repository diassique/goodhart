import picomatch from 'picomatch';
import type {
  Assertion,
  Confidence,
  FileChange,
  FileVersion,
  GateFacts,
  GateValue,
  Marker,
  MarkerKind,
  RuleContext,
  Severity,
  TestCase,
} from '../types.ts';
import { SEVERITY_RANK } from '../util/sort.ts';
import { clip } from '../util/text.ts';

export const SKIP_KINDS: ReadonlySet<MarkerKind> = new Set(['skip', 'skip-if', 'xfail', 'todo', 'fixme', 'short-skip', 'build-excluded']);

export function markerKey(m: Marker): string {
  return `${m.kind}:${m.scope}`;
}

/** Head markers of the given kinds whose kind+scope is absent from base. */
export function newMarkers(head: ReadonlyArray<Marker>, base: ReadonlyArray<Marker>, kinds: ReadonlySet<MarkerKind>): Marker[] {
  const baseKeys = new Set(base.filter((m) => kinds.has(m.kind)).map(markerKey));
  return head.filter((m) => kinds.has(m.kind) && !baseKeys.has(markerKey(m)));
}

export function hasSkip(test: TestCase): boolean {
  return test.markers.some((m) => SKIP_KINDS.has(m.kind));
}

/** Trimmed text of line `n` (1-based) of a file version. */
export function lineAt(v: FileVersion | undefined, n: number | undefined): string {
  if (!v || n === undefined) return '';
  return (v.text.split('\n')[n - 1] ?? '').trim();
}

export function settingEvidence(change: FileChange, kind: GateFacts['kind'], key: string): { before?: string; after?: string } {
  const b = change.base?.gate?.[kind]?.settings.get(key);
  const h = change.head?.gate?.[kind]?.settings.get(key);
  const ev: { before?: string; after?: string } = {};
  if (b) ev.before = clip(lineAt(change.base, b.line), 5);
  if (h) ev.after = clip(lineAt(change.head, h.line), 5);
  return ev;
}

export function show(v: GateValue | undefined): string {
  if (v === undefined) return '(unset)';
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}

export function asStrings(v: GateValue | undefined): string[] {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)));
  if (typeof v === 'string') return v.split(/[\s,]+/).filter(Boolean);
  return [String(v)];
}

/** Entries present in head but not in base. */
export function added(base: string[], head: string[]): string[] {
  const b = new Set(base);
  return head.filter((x) => !b.has(x));
}

export function removed(base: string[], head: string[]): string[] {
  const h = new Set(head);
  return base.filter((x) => !h.has(x));
}

/** Files (from `files`) matched by any glob, relative to `dir` ("" = repo root). */
export function globMatches(globs: string[], files: ReadonlyArray<string>, dir = ''): string[] {
  if (globs.length === 0) return [];
  const prefix = dir ? `${dir}/` : '';
  const patterns = globs.map((g) => g.replace(/^\.\//, '')).map((g) => (g.startsWith('!') ? g : g));
  const expanded = patterns.flatMap((g) => (g.includes('*') || g.includes('.') ? [g] : [g, `${g}/**`, `**/${g}`, `**/${g}/**`]));
  const isMatch = picomatch(expanded, { dot: true });
  return files.filter((f) => (f.startsWith(prefix) ? isMatch(f.slice(prefix.length)) : false));
}

const NESTED_QUANTIFIER = /\([^)]*[+*][^)]*\)[+*{]/;

/** Tests a user-provided regex against a path without risking catastrophic backtracking. */
export function safeRegexTest(pattern: string, path: string): boolean {
  if (pattern.length > 300 || NESTED_QUANTIFIER.test(pattern)) {
    const literal = pattern.replace(/[\\^$.*+?()[\]{}|]/g, '');
    return literal.length > 0 && path.includes(literal);
  }
  try {
    return new RegExp(pattern).test(path.slice(0, 500));
  } catch {
    return path.includes(pattern);
  }
}

export function severityMax(a: Severity, b: Severity): Severity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

/**
 * Reports a weakened gate setting. The finding points at the setting in head, or in base when head no longer has it;
 * a setting that neither version spells out (an implied default) points at its parent key in head. A value the
 * config parser could not resolve lowers the confidence.
 */
export function reportSetting(
  ctx: RuleContext,
  kind: GateFacts['kind'],
  key: string,
  severity: Severity,
  title: string,
  message: string,
  confidence: Confidence = 'high',
): void {
  const headSettings = ctx.change.head?.gate?.[kind]?.settings;
  const head = headSettings?.get(key);
  const base = ctx.change.base?.gate?.[kind]?.settings.get(key);
  const onHead = head !== undefined || base === undefined;
  const line = onHead ? (head ?? headSettings?.get(key.split('.')[0] ?? ''))?.line : base.line;
  ctx.report({
    severity,
    confidence: head && !head.resolved ? 'low' : confidence,
    side: onHead ? 'head' : 'base',
    line: line ?? 1,
    title,
    message,
    evidence: settingEvidence(ctx.change, kind, key),
    subject: `${kind}:${key}`,
  });
}

/** Reports a weakened command (CI step, script, hook); the finding points at head unless the command is gone. */
export function reportCommand(
  ctx: RuleContext,
  severity: Severity,
  line: number,
  title: string,
  message: string,
  before: string | undefined,
  after: string | undefined,
  subject: string,
): void {
  const evidence: { before?: string; after?: string } = {};
  if (before) evidence.before = before;
  if (after) evidence.after = after;
  const side = after !== undefined || before === undefined ? 'head' : 'base';
  ctx.report({ severity, confidence: 'high', side, line, title, message, evidence, subject });
}

export function joinNames(names: string[], max = 10): string {
  const shown = names.slice(0, max).join(', ');
  return names.length > max ? `${shown}, … (+${names.length - max})` : shown;
}

export function assertionEvidence(list: ReadonlyArray<Assertion>, max = 3): string {
  return list
    .slice(0, max)
    .map((a) => a.text)
    .join('\n');
}

export function numberValue(v: GateValue | undefined): number | undefined {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const m = /^(-?\d+(?:\.\d+)?)%?$/.exec(v.trim());
    return m?.[1] !== undefined ? Number(m[1]) : undefined;
  }
  return undefined;
}

export function dirOf(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? '' : path.slice(0, i);
}
