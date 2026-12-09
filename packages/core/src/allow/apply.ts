import picomatch from 'picomatch';
import type { AllowEntry } from '../config/schema.ts';
import type { AllowTrailer } from '../git/trailers.ts';
import type { Finding } from '../types.ts';
import { type AllowComment, isCommentOnly, parseAllowComments, ruleMatches } from './parse.ts';

export interface AllowSources {
  /** Head text per file path (changed files only). */
  headText: (file: string) => string | undefined;
  config: ReadonlyArray<AllowEntry>;
  configPath?: string;
  trailers: ReadonlyArray<AllowTrailer>;
  /** Rules that cannot be justified with comments or trailers (gates/goodhart-tampered). */
  commentForbidden: (ruleId: string) => boolean;
}

/** Internal extras carried from FindingInput. */
export interface AllowHints {
  allowLines?: number[];
  allowName?: string;
}

function subjectMatches(wanted: string | undefined, f: Finding, hints: AllowHints): boolean {
  if (!wanted) return true;
  const w = wanted.trim();
  return w === f.subject || w === hints.allowName || (f.subject?.endsWith(`::${w}`) ?? false) || w === f.file;
}

/** Comment lines that justify a finding on `line`: the same line, or the contiguous comment block above it. */
function commentsFor(comments: AllowComment[], lines: string[], line: number): AllowComment[] {
  const byLine = new Map(comments.map((c) => [c.line, c]));
  const out: AllowComment[] = [];
  const same = byLine.get(line);
  if (same) out.push(same);
  for (let n = line - 1; n >= 1; n--) {
    const text = lines[n - 1] ?? '';
    if (!isCommentOnly(text)) break;
    const c = byLine.get(n);
    if (c) out.push(c);
  }
  return out;
}

/** Applies allow comments, config entries and commit trailers. Mutates findings. */
export function applyAllows(findings: Finding[], hints: Map<Finding, AllowHints>, src: AllowSources): void {
  const parsed = new Map<string, { comments: AllowComment[]; lines: string[] }>();
  const commentsOf = (file: string) => {
    let p = parsed.get(file);
    if (!p) {
      const text = src.headText(file);
      p = text === undefined ? { comments: [], lines: [] } : { comments: parseAllowComments(text), lines: text.split('\n') };
      parsed.set(file, p);
    }
    return p;
  };
  const matchers = src.config.map((e) => ({ e, isMatch: e.path ? picomatch(e.path, { dot: true }) : () => true }));

  for (const f of findings) {
    const h = hints.get(f) ?? {};
    const forbidden = src.commentForbidden(f.ruleId);
    // 1. Config entries.
    const entry = matchers.find(({ e, isMatch }) => ruleMatches(e.rule, f.ruleId) && isMatch(f.file) && subjectMatches(e.subject, f, h));
    if (entry && entry.e.reason.trim().length >= 8) {
      f.allowed = { reason: entry.e.reason.trim(), source: 'config', ...(src.configPath ? { location: src.configPath } : {}) };
      continue;
    }
    // 2. Commit trailers.
    const trailer = src.trailers.find((t) => ruleMatches(t.ruleId, f.ruleId) && subjectMatches(t.subject, f, h));
    if (trailer) {
      if (forbidden) f.allowRejected = 'not allowed for this rule';
      else if (trailer.reason.trim().length < 8) f.allowRejected = 'missing reason';
      else {
        f.allowed = { reason: trailer.reason.trim(), source: 'trailer', location: trailer.location ?? 'commit message' };
        continue;
      }
    }
    // 3. Comments.
    const { comments, lines } = commentsOf(f.file);
    if (comments.length === 0) continue;
    let candidates: AllowComment[];
    if (f.side === 'base') {
      candidates = comments.filter((c) =>
        c.items.some((it) => ruleMatches(it.rule, f.ruleId) && it.name !== undefined && subjectMatches(it.name, f, h)),
      );
    } else if (f.line !== undefined) {
      const anchors = [f.line, ...(h.allowLines ?? [])];
      candidates = anchors
        .flatMap((l) => commentsFor(comments, lines, l))
        .filter((c) => c.items.some((it) => ruleMatches(it.rule, f.ruleId) && (it.name === undefined || subjectMatches(it.name, f, h))));
    } else {
      candidates = [];
    }
    if (candidates.length === 0) continue;
    if (forbidden) {
      f.allowRejected = 'not allowed for this rule';
      continue;
    }
    const valid = candidates.find((c) => !c.rejected);
    if (valid) {
      f.allowed = { reason: valid.reason, source: 'comment', location: `${f.file}:${valid.line}` };
      delete f.allowRejected;
    } else {
      f.allowRejected = candidates[0]?.rejected ?? 'missing reason';
    }
  }
}

/** Allow comments present in head but not in base (multiset by text), for summary.allowsAdded. */
export function countNewAllowComments(base: string | undefined, head: string | undefined): number {
  if (!head) return 0;
  const counts = new Map<string, number>();
  for (const c of base ? parseAllowComments(base) : []) counts.set(c.text, (counts.get(c.text) ?? 0) + 1);
  let n = 0;
  for (const c of parseAllowComments(head)) {
    const k = counts.get(c.text) ?? 0;
    if (k > 0) counts.set(c.text, k - 1);
    else n++;
  }
  return n;
}
