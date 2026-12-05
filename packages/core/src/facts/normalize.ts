/**
 * Text normalization: drops comments, collapses whitespace, unifies quotes,
 * removes trailing commas, outer parentheses and `await`, and canonicalizes
 * True/False/None (Python) and nil (Go).
 */
export type Syntax = 'python' | 'c-like';

export interface Token {
  kind: 'word' | 'string' | 'punct';
  value: string;
}

const PUNCT3 = ['===', '!==', '**=', '...', '>>>', '<<=', '>>='];
const PUNCT2 = [
  '==',
  '!=',
  '<=',
  '>=',
  '=>',
  '&&',
  '||',
  '??',
  '?.',
  '++',
  '--',
  '+=',
  '-=',
  '*=',
  '/=',
  '::',
  ':=',
  '->',
  '<<',
  '>>',
  '**',
  '//',
];

function isWordChar(c: string): boolean {
  return /[\p{L}\p{N}_$]/u.test(c);
}

/** Tokenizes code, skipping comments and whitespace. */
export function tokenize(text: string, syntax: Syntax): Token[] {
  const out: Token[] = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    const c = text[i] as string;
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++;
      continue;
    }
    if (syntax === 'python' && c === '#') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    if (syntax === 'c-like' && c === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    if (syntax === 'c-like' && c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    // Python string prefixes (r, b, u, f and combinations).
    if (syntax === 'python' && /[rRbBuUfF]/.test(c)) {
      const m = /^[rRbBuUfF]{1,2}(?=['"])/.exec(text.slice(i, i + 3));
      if (m) {
        const prefix = m[0].toLowerCase();
        const str = readString(text, i + m[0].length, syntax);
        out.push({ kind: 'string', value: prefix.includes('f') ? `f${str.value}` : str.value });
        i = str.end;
        continue;
      }
    }
    if (c === '"' || c === "'" || c === '`') {
      const str = readString(text, i, syntax);
      out.push({ kind: 'string', value: str.value });
      i = str.end;
      continue;
    }
    if (isWordChar(c)) {
      let j = i + 1;
      while (
        j < n &&
        (isWordChar(text[j] as string) || (text[j] === '.' && /\d/.test(text[i] as string) && /\d/.test(text[j + 1] ?? '')))
      ) {
        j++;
      }
      out.push({ kind: 'word', value: text.slice(i, j) });
      i = j;
      continue;
    }
    const three = text.slice(i, i + 3);
    if (PUNCT3.includes(three)) {
      out.push({ kind: 'punct', value: three });
      i += 3;
      continue;
    }
    const two = text.slice(i, i + 2);
    if (PUNCT2.includes(two)) {
      out.push({ kind: 'punct', value: two });
      i += 2;
      continue;
    }
    out.push({ kind: 'punct', value: c });
    i++;
  }
  return out;
}

function readString(text: string, start: number, syntax: Syntax): { value: string; end: number } {
  const q = text[start] as string;
  const n = text.length;
  const triple = syntax === 'python' && text.slice(start, start + 3) === q.repeat(3);
  const delim = triple ? q.repeat(3) : q;
  let i = start + delim.length;
  let body = '';
  while (i < n) {
    if (text.startsWith(delim, i)) {
      i += delim.length;
      break;
    }
    const ch = text[i] as string;
    if (ch === '\\' && q !== '`' && i + 1 < n) {
      const next = text[i + 1] as string;
      // Unescape quotes so 'it\'s' and "it's" normalize the same way.
      body += next === "'" || next === '"' ? next : `\\${next}`;
      i += 2;
      continue;
    }
    if (ch === '\n' && !triple && q !== '`') break;
    body += ch;
    i++;
  }
  if (q === '`' && body.includes('${')) return { value: `\`${body}\``, end: i };
  return { value: JSON.stringify(body), end: i };
}

function isWordish(t: Token): boolean {
  return t.kind === 'word' || t.kind === 'string';
}

const OPENERS: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

/** Joins tokens canonically: a single space only between two word-like tokens. */
export function joinTokens(tokens: Token[]): string {
  let out = '';
  let prev: Token | undefined;
  for (const t of tokens) {
    if (prev && isWordish(prev) && isWordish(t)) out += ' ';
    out += t.value;
    prev = t;
  }
  return out;
}

function stripOuterParens(tokens: Token[]): Token[] {
  let ts = tokens;
  while (ts.length >= 2 && ts[0]?.value === '(' && ts[ts.length - 1]?.value === ')') {
    let depth = 0;
    let wraps = true;
    for (let i = 0; i < ts.length; i++) {
      const v = ts[i]?.value as string;
      if (v in OPENERS) depth++;
      else if (v === ')' || v === ']' || v === '}') depth--;
      if (depth === 0 && i < ts.length - 1) {
        wraps = false;
        break;
      }
    }
    if (!wraps) break;
    ts = ts.slice(1, -1);
  }
  return ts;
}

export type NormLanguage = 'python' | 'javascript' | 'typescript' | 'tsx' | 'go';

export function syntaxOf(lang: NormLanguage): Syntax {
  return lang === 'python' ? 'python' : 'c-like';
}

/** Normalized tokens (used for similarity). */
export function normalizedTokens(text: string, lang: NormLanguage): Token[] {
  const raw = tokenize(text, syntaxOf(lang));
  const out: Token[] = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i] as Token;
    if (t.kind === 'word' && t.value === 'await') continue;
    if (t.kind === 'punct' && t.value === ',') {
      const next = raw[i + 1]?.value;
      if (next === ')' || next === ']' || next === '}') continue;
    }
    if (t.kind === 'word') {
      if (lang === 'python') {
        if (t.value === 'True') {
          out.push({ kind: 'word', value: 'true' });
          continue;
        }
        if (t.value === 'False') {
          out.push({ kind: 'word', value: 'false' });
          continue;
        }
        if (t.value === 'None') {
          out.push({ kind: 'word', value: 'null' });
          continue;
        }
      }
      if (lang === 'go' && t.value === 'nil') {
        out.push({ kind: 'word', value: 'null' });
        continue;
      }
      if (/^\d[\d_]*$/.test(t.value) && t.value.includes('_')) {
        out.push({ kind: 'word', value: t.value.replace(/_/g, '') });
        continue;
      }
    }
    out.push(t);
  }
  return out;
}

/** Canonical normalized text of a code fragment. */
export function normalize(text: string, lang: NormLanguage): string {
  return joinTokens(stripOuterParens(normalizedTokens(text, lang)));
}

/** Language-agnostic whitespace collapse (for fingerprints and line keys). */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
