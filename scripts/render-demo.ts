#!/usr/bin/env node
/**
 * Renders the colored output of `goodhart demo` as a terminal window in docs/demo.svg, the image in the README.
 *   pnpm build && node scripts/render-demo.ts
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = execFileSync(process.execPath, [path.join(root, 'packages', 'cli', 'dist', 'cli.js'), 'demo', '--color'], {
  encoding: 'utf8',
  env: { ...process.env, COLUMNS: '100' },
});

// GitHub's dark palette.
const COLORS: Record<number, string> = {
  30: '#484f58',
  31: '#ff7b72',
  32: '#3fb950',
  33: '#d29922',
  34: '#58a6ff',
  35: '#bc8cff',
  36: '#39c5cf',
  37: '#e6edf3',
  90: '#6e7681',
  91: '#ffa198',
  92: '#56d364',
  93: '#e3b341',
  94: '#79c0ff',
  95: '#d2a8ff',
  96: '#56d4dd',
  97: '#ffffff',
};
const FG = '#e6edf3';
const BG = '#0d1117';

interface Style {
  fg?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
}

/** Splits a line into text runs with their style, following the SGR codes picocolors writes. */
function runs(line: string): Array<{ text: string; style: Style }> {
  const out: Array<{ text: string; style: Style }> = [];
  let style: Style = {};
  for (const part of line.split(/(\x1b\[[0-9;]*m)/)) {
    const sgr = /^\x1b\[([0-9;]*)m$/.exec(part);
    if (!sgr) {
      if (part) out.push({ text: part, style: { ...style } });
      continue;
    }
    for (const code of (sgr[1] || '0').split(';').map(Number)) {
      if (code === 0) style = {};
      else if (code === 1) style.bold = true;
      else if (code === 2) style.dim = true;
      else if (code === 22) style = { ...style, bold: false, dim: false };
      else if (code === 39) delete style.fg;
      else if (code === 49) delete style.bg;
      else if (COLORS[code]) style.fg = COLORS[code];
      else if (COLORS[code - 10]) style.bg = COLORS[code - 10];
    }
  }
  return out;
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const CHAR_W = 8.4;
const LINE_H = 20;
const PAD = 20;
const TOP = 44;
// The false-positive link is useful in a terminal, where it is clickable, but only widens the picture.
const lines = output
  .replace(/\n+$/, '')
  .split('\n')
  .filter((l) => !l.includes('Not a weakening?'));
const cols = Math.max(...lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').length));
const width = Math.ceil(cols * CHAR_W + PAD * 2);
const height = TOP + lines.length * LINE_H + PAD;

const body: string[] = [];
lines.forEach((line, i) => {
  const y = TOP + i * LINE_H + 14;
  let x = PAD;
  for (const { text, style } of runs(line)) {
    const w = text.length * CHAR_W;
    if (style.bg) body.push(`<rect x="${x.toFixed(1)}" y="${y - 14}" width="${w.toFixed(1)}" height="${LINE_H - 2}" fill="${style.bg}"/>`);
    const attrs = [`x="${x.toFixed(1)}"`, `y="${y}"`, `fill="${style.fg ?? FG}"`];
    if (style.bold) attrs.push('font-weight="bold"');
    if (style.dim) attrs.push('opacity="0.6"');
    body.push(`<text ${attrs.join(' ')} xml:space="preserve">${xml(text)}</text>`);
    x += w;
  }
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Output of goodhart demo">
<rect width="${width}" height="${height}" rx="10" fill="${BG}"/>
<circle cx="22" cy="20" r="6" fill="#ff5f57"/><circle cx="42" cy="20" r="6" fill="#febc2e"/><circle cx="62" cy="20" r="6" fill="#28c840"/>
<text x="${width / 2}" y="24" fill="#8b949e" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13">npx goodhart demo</text>
<g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace" font-size="14">
${body.join('\n')}
</g>
</svg>
`;
writeFileSync(path.join(root, 'docs', 'demo.svg'), svg);
process.stdout.write(`wrote docs/demo.svg (${lines.length} lines, ${width}×${height})\n`);
