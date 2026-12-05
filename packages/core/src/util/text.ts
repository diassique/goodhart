import type { ReportWarning } from '../types.ts';

export const MAX_FILE_BYTES = 1024 * 1024;

export type DecodeResult =
  | { kind: 'text'; text: string; warning?: ReportWarning }
  | { kind: 'binary' }
  | { kind: 'too-large'; size: number };

const decoder = new TextDecoder('utf-8', { fatal: true });
const lenientDecoder = new TextDecoder('utf-8', { fatal: false });

/** Decodes file bytes: size limit, binary detection, BOM, invalid UTF-8, CRLF → LF. */
export function decodeFile(bytes: Uint8Array, path: string): DecodeResult {
  if (bytes.byteLength > MAX_FILE_BYTES) return { kind: 'too-large', size: bytes.byteLength };
  const probe = Math.min(bytes.byteLength, 8000);
  for (let i = 0; i < probe; i++) {
    if (bytes[i] === 0) return { kind: 'binary' };
  }
  let start = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  const view = start ? bytes.subarray(start) : bytes;
  let text: string;
  let warning: ReportWarning | undefined;
  try {
    text = decoder.decode(view);
  } catch {
    text = lenientDecoder.decode(view);
    warning = { code: 'invalid-utf8', message: 'Invalid UTF-8 replaced with U+FFFD', file: path };
  }
  text = toLf(text);
  return warning ? { kind: 'text', text, warning } : { kind: 'text', text };
}

export function toLf(text: string): string {
  return text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text;
}

export function splitLines(text: string): string[] {
  return text.split('\n');
}

/** Returns lines [start, end] (1-based, inclusive) joined with \n. */
export function sliceLines(text: string, start: number, end: number): string {
  return splitLines(text)
    .slice(Math.max(0, start - 1), end)
    .join('\n');
}

/** Truncates to at most `maxLines` lines and `maxChars` characters. */
export function clip(text: string, maxLines = 5, maxChars = 300): string {
  let lines = text.split('\n');
  let truncated = false;
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    truncated = true;
  }
  let out = lines.join('\n');
  if (out.length > maxChars) {
    out = out.slice(0, maxChars);
    truncated = true;
  }
  return truncated ? `${out}…` : out;
}

/** Removes the common leading indentation of all non-empty lines. */
export function dedent(text: string): string {
  const lines = text.split('\n');
  let min = Number.POSITIVE_INFINITY;
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const m = /^[ \t]*/.exec(line);
    min = Math.min(min, m ? m[0].length : 0);
  }
  if (!Number.isFinite(min) || min === 0) return text;
  return [lines[0] ?? '', ...lines.slice(1).map((l) => l.slice(min))].join('\n');
}
