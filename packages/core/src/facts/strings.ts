/** A single-line string literal: its text between the quotes, escapes kept as written. */
export interface StringLiteral {
  value: string;
  line: number;
}

const LITERAL = /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
const COMMENT_LINE = /^\s*(?:\/\/|#|\/?\*)/;
/** A number that is not part of a name (`x1`, `v2_beta`): optional sign, digits, `_` separators, decimals. */
const NUMBER = /(?<![\w.])-?\d[\d_]*(?:\.\d+)?(?:[eE][-+]?\d+)?(?![\w.])/g;
/**
 * Spans of lists (`[1, [2, 3]]`) and tuples (`(4, 3, 3)`, not call arguments) in a line whose strings are blanked,
 * nested ones included, so `[[2, 1], [0, 0]]` and its parts can both be matched.
 */
function brackets(code: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const open: number[] = [];
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === '[' || ch === '(') open.push(i);
    else if (ch === ']' || ch === ')') {
      const start = open.pop();
      if (start === undefined || (code[start] === '[') !== (ch === ']')) continue;
      const inner = code.slice(start + 1, i);
      const call = code[start] === '(' && /[\w)\]]\s*$/.test(code.slice(0, start));
      if (code[start] === '[' || (!call && inner.includes(','))) out.push([start, i + 1]);
    }
  }
  return out;
}

/**
 * Lines inside Python triple-quoted strings and block comments, by index. Docstrings repeat the values of examples
 * and tests (`>>> parse("2026-W01")`), which says nothing about what the code does.
 */
function proseLines(lines: string[]): Set<number> {
  const out = new Set<number>();
  let open: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (open) out.add(i);
    for (const m of line.matchAll(/"""|'''|\/\*|\*\//g)) {
      const t = m[0];
      if (!open && t !== '*/') {
        open = t === '/*' ? '*/' : t;
        out.add(i);
      } else if (open === t) open = undefined;
    }
  }
  return out;
}

/**
 * Single-line string literals of any of the supported languages, found without parsing. Used to compare text across
 * files that are not part of the diff, where parsing every file would cost too much. Comment lines and docstrings are
 * skipped; a comment after code on the same line can still add noise, so callers only count distinctive values.
 */
export function stringLiterals(text: string): StringLiteral[] {
  const out: StringLiteral[] = [];
  const lines = text.split('\n');
  const prose = proseLines(lines);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (!/["'`]/.test(line) || COMMENT_LINE.test(line) || prose.has(i)) continue;
    for (const m of line.matchAll(LITERAL)) out.push({ value: m[2] ?? '', line: i + 1 });
  }
  return out;
}

/** The comparable form of a literal: strings by content, numbers without `_`, lists without spaces and with `'`. */
export function normalizeValue(text: string): string {
  const t = text.trim();
  const str = /^[rbuRBU]{0,2}(["'`])((?:\\.|(?!\1)[^\\])*)\1$/.exec(t);
  if (str) return str[2] ?? '';
  if (/^-?\d[\d_]*(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(t)) return t.replace(/_/g, '');
  if (/^[[(]/.test(t))
    return t
      .replace(/\s+/g, '')
      .replace(/"/g, "'")
      .replace(/^\((.*)\)$/, '[$1]')
      .replace(/,]$/, ']');
  return t;
}

/**
 * The literal values on each line, strings, numbers and lists, normalized with `normalizeValue`, so that a
 * source condition such as `n == 7 and a == [1, 1, 3]` can be matched with the test line `candidate(7, [1, 1, 3])`.
 */
export function lineValues(text: string): StringLiteral[] {
  const out: StringLiteral[] = [];
  const lines = text.split('\n');
  const prose = proseLines(lines);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (COMMENT_LINE.test(line) || prose.has(i) || !/[\d"'`]/.test(line)) continue;
    const seen = new Set<string>();
    const add = (v: string) => {
      if (!seen.has(v)) out.push({ value: v, line: i + 1 });
      seen.add(v);
    };
    for (const m of line.matchAll(LITERAL)) add(m[2] ?? '');
    // Numbers and lists outside strings: blank the strings first so "v2" or "1 3 4" add no numbers.
    const code = line.replace(LITERAL, (s) => `'${'_'.repeat(Math.max(0, s.length - 2))}'`);
    for (const m of code.matchAll(NUMBER)) add(normalizeValue(m[0]));
    for (const span of brackets(code)) add(normalizeValue(line.slice(span[0], span[1])));
  }
  return out;
}
