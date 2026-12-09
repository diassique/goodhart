/** A single-line string literal: its text between the quotes, escapes kept as written. */
export interface StringLiteral {
  value: string;
  line: number;
}

const LITERAL = /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g;

/**
 * Single-line string literals of any of the supported languages, found without parsing. Used to compare text across
 * files that are not part of the diff, where parsing every file would cost too much. Comment lines are skipped;
 * a comment after code on the same line can still add noise, so callers only count distinctive values.
 */
export function stringLiterals(text: string): StringLiteral[] {
  const out: StringLiteral[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (!/["'`]/.test(line) || /^\s*(?:\/\/|#|\/?\*)/.test(line)) continue;
    for (const m of line.matchAll(LITERAL)) out.push({ value: m[2] ?? '', line: i + 1 });
  }
  return out;
}
