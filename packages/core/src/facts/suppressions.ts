import type { CommentInfo, Language, Suppression, SuppressionTool } from '../types.ts';
import { collapseWhitespace } from './normalize.ts';

interface Pattern {
  re: RegExp;
  tool: SuppressionTool;
  kind: string;
  scope: Suppression['scope'] | ((m: RegExpExecArray, c: CommentInfo, ctx: ScopeCtx) => Suppression['scope']);
  /** Group index holding the rule list. */
  rules?: number;
  langs?: Language[];
}

interface ScopeCtx {
  /** The comment is before the first code line of the file. */
  atFileStart: boolean;
  /** A later `eslint-enable` comment ends the disabled block. */
  enabledLater: () => boolean;
}

const PY: Language[] = ['python'];
const JS: Language[] = ['javascript', 'typescript', 'tsx'];
const GO: Language[] = ['go'];

const PATTERNS: Pattern[] = [
  // ESLint (the rule list is cleaned up in code, see cleanRuleList)
  { re: /eslint-disable-next-line\b(.*)/, tool: 'eslint', kind: 'eslint-disable-next-line', scope: 'next-line', rules: 1, langs: JS },
  { re: /eslint-disable-line\b(.*)/, tool: 'eslint', kind: 'eslint-disable-line', scope: 'line', rules: 1, langs: JS },
  {
    re: /^\/\*\s*eslint-disable(?![-\w])(.*)/s,
    tool: 'eslint',
    kind: 'eslint-disable',
    // A block without a later eslint-enable, or at the top of the file, covers the file.
    scope: (_m, _c, ctx) => (ctx.atFileStart || !ctx.enabledLater() ? 'file' : 'block'),
    rules: 1,
    langs: JS,
  },
  // TypeScript
  { re: /^\/\/\s*@ts-ignore\b/, tool: 'typescript', kind: '@ts-ignore', scope: 'next-line', langs: JS },
  { re: /^\/\/\s*@ts-expect-error\b/, tool: 'typescript', kind: '@ts-expect-error', scope: 'next-line', langs: JS },
  { re: /^\/\/\s*@ts-nocheck\b/, tool: 'typescript', kind: '@ts-nocheck', scope: 'file', langs: JS },
  // Biome
  { re: /biome-ignore-all\s([^:]*):/, tool: 'biome', kind: 'biome-ignore-all', scope: 'file', rules: 1, langs: JS },
  { re: /biome-ignore-start\s([^:]*):/, tool: 'biome', kind: 'biome-ignore-start', scope: 'block', rules: 1, langs: JS },
  { re: /biome-ignore(?![-\w])\s([^:]*):/, tool: 'biome', kind: 'biome-ignore', scope: 'next-line', rules: 1, langs: JS },
  // Deno
  { re: /^\/\/\s*deno-lint-ignore-file\b(.*)$/, tool: 'deno', kind: 'deno-lint-ignore-file', scope: 'file', rules: 1, langs: JS },
  { re: /^\/\/\s*deno-lint-ignore(?!-)\b(.*)$/, tool: 'deno', kind: 'deno-lint-ignore', scope: 'next-line', rules: 1, langs: JS },
  // JS coverage
  { re: /istanbul\s+ignore\s+file/, tool: 'coverage', kind: 'istanbul ignore file', scope: 'file', langs: JS },
  { re: /istanbul\s+ignore\s+(next|if|else)/, tool: 'coverage', kind: 'istanbul ignore', scope: 'next-line', langs: JS },
  // `stop` only closes a `start` region, so it is not a suppression of its own.
  {
    re: /\b(c8|v8)\s+ignore\s+(next|start|file)/,
    tool: 'coverage',
    kind: 'c8 ignore',
    scope: (m) => (m[2] === 'next' ? 'next-line' : m[2] === 'file' ? 'file' : 'block'),
    langs: JS,
  },
  // Python
  { re: /#\s*type:\s*ignore(?:\[([^\]]*)\])?/, tool: 'mypy', kind: '# type: ignore', scope: 'line', rules: 1, langs: PY },
  { re: /#\s*pyright:\s*ignore(?:\[([^\]]*)\])?/, tool: 'pyright', kind: '# pyright: ignore', scope: 'line', rules: 1, langs: PY },
  { re: /^#\s*pyright:\s*(basic|off)\b/, tool: 'pyright', kind: '# pyright: basic', scope: 'file', langs: PY },
  { re: /^#\s*mypy:\s*ignore-errors\b/, tool: 'mypy', kind: '# mypy: ignore-errors', scope: 'file', langs: PY },
  { re: /^#\s*(?:ruff|flake8):\s*noqa\b/, tool: 'ruff', kind: '# ruff: noqa', scope: 'file', langs: PY },
  { re: /#\s*noqa(?::\s*([A-Z]+\d+(?:[\s,]+[A-Z]+\d+)*))?/, tool: 'ruff', kind: '# noqa', scope: 'line', rules: 1, langs: PY },
  { re: /^#\s*pylint:\s*skip-file\b/, tool: 'pylint', kind: '# pylint: skip-file', scope: 'file', langs: PY },
  {
    re: /#\s*pylint:\s*disable=([\w\-,\s]+)/,
    tool: 'pylint',
    kind: '# pylint: disable',
    scope: (_m, c) => (c.ownLine ? 'block' : 'line'),
    rules: 1,
    langs: PY,
  },
  { re: /#\s*pragma:\s*no\s+(cover|branch)\b/, tool: 'coverage', kind: '# pragma: no cover', scope: 'line', langs: PY },
  // Go
  { re: /^\/\/\s*lint:file-ignore\s+(\S+)/, tool: 'staticcheck', kind: '//lint:file-ignore', scope: 'file', rules: 1, langs: GO },
  { re: /^\/\/\s*lint:ignore\s+(\S+)/, tool: 'staticcheck', kind: '//lint:ignore', scope: 'next-line', rules: 1, langs: GO },
  { re: /^\/\/\s*nolint(?::([\w,-]+))?/, tool: 'golangci', kind: '//nolint', scope: 'line', rules: 1, langs: GO },
  { re: /\/\/\s*#nosec(?:\s+(G\d+(?:[\s,]+G\d+)*))?/, tool: 'gosec', kind: '// #nosec', scope: 'line', rules: 1, langs: GO },
];

// Turns `no-x, no-y -- reason` (optionally followed by the block-comment end) into ["no-x", "no-y"].
function cleanRuleList(raw: string): string[] {
  let text = raw;
  const close = text.indexOf('*/');
  if (close !== -1) text = text.slice(0, close);
  const desc = text.indexOf('--');
  if (desc !== -1) text = text.slice(0, desc);
  return text
    .split(/[\s,]+/)
    .map((r) => r.trim())
    .filter(Boolean);
}

/** Exposed for the ReDoS test. */
export const SUPPRESSION_PATTERNS: RegExp[] = PATTERNS.map((p) => p.re);

/** Suppressions found in comments. `lineText(n)` returns the source line n (1-based). */
export function suppressionsFromComments(
  comments: CommentInfo[],
  lang: Language,
  lineText: (n: number) => string,
  firstCodeLine: number,
): Suppression[] {
  const out: Suppression[] = [];
  for (const c of comments) {
    // A trailing `goodhart-allow …` justifies the suppression; its reason text must not be parsed as a suppression.
    const allowAt = c.text.indexOf('goodhart-allow');
    const text = (allowAt === -1 ? c.text : c.text.slice(0, allowAt).replace(/(?:#|\/\/|\/\*)\s*$/, '')).trim();
    if (!text) continue;
    const kinds = new Set<string>();
    for (const p of PATTERNS) {
      if (p.langs && !p.langs.includes(lang)) continue;
      if (kinds.has(p.kind)) continue;
      const m = p.re.exec(text);
      if (!m) continue;
      kinds.add(p.kind);
      const ctx: ScopeCtx = {
        atFileStart: c.range.startLine < firstCodeLine,
        enabledLater: () => comments.some((o) => o.range.startLine > c.range.startLine && /^\/\*\s*eslint-enable\b/.test(o.text.trim())),
      };
      const scope = typeof p.scope === 'function' ? p.scope(m, c, ctx) : p.scope;
      const rules = p.rules !== undefined ? cleanRuleList(m[p.rules] ?? '') : [];
      out.push({
        kind: p.kind,
        tool: p.tool,
        scope,
        rules,
        range: c.range,
        text,
        lineKey: collapseWhitespace(lineText(c.range.startLine)),
      });
    }
  }
  return out;
}
