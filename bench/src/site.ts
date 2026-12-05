#!/usr/bin/env node
/** Step 7: static Agent Cheat Index page (inline CSS, inline SVG) + data.csv. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { type PrecisionFile, RULES } from '@goodhart/core';
import { BENCH, FILES, type Label, log, readJsonl, type SampleItem } from './common.ts';
import type { GroupStats, IndexData } from './metrics.ts';

const AGENT_NAMES: Record<string, string> = {
  codex: 'OpenAI Codex',
  copilot: 'GitHub Copilot',
  'claude-code': 'Claude Code',
  cursor: 'Cursor',
  devin: 'Devin',
  jules: 'Google Jules',
  human: 'Humans (same repos)',
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const name = (g: string) => AGENT_NAMES[g] ?? g;

/** Neutral headline from the data. */
export function headline(index: IndexData): string {
  const agents = index.groups.filter((g) => g.group !== 'human');
  if (agents.length === 0 || index.population === 0) return 'No data yet: run the bench pipeline to build the index.';
  const total = agents.reduce((a, g) => a + g.prs, 0);
  const flagged = agents.reduce((a, g) => a + g.flagged, 0);
  const human = index.groups.find((g) => g.group === 'human');
  const rate = total ? flagged / total : 0;
  const base = `Coding agents weakened quality gates in ${pct(rate)} of pull requests that touched tests or check configs`;
  if (human && human.prs > 0 && human.rate > 0) {
    const ratio = rate / human.rate;
    const overlap = agents.every((a) => a.ciLow <= human.ciHigh);
    return overlap
      ? `${base}; humans in the same repositories: ${pct(human.rate)} (the difference is within the confidence intervals).`
      : `${base} — ${ratio.toFixed(1)}× the rate of humans in the same repositories.`;
  }
  return `${base}.`;
}

/** Bar chart with 95% CI whiskers and a horizontal human line. */
export function chart(groups: GroupStats[]): string {
  const agents = groups.filter((g) => g.group !== 'human');
  const human = groups.find((g) => g.group === 'human');
  const width = 640;
  const height = 280;
  const left = 48;
  const bottom = 40;
  const plotH = height - bottom - 16;
  const max = Math.max(0.05, ...groups.map((g) => g.ciHigh)) * 1.1;
  const y = (v: number) => 16 + plotH - (v / max) * plotH;
  const bw = Math.min(64, (width - left - 16) / Math.max(1, agents.length) - 16);
  const parts: string[] = [];
  for (let t = 0; t <= 4; t++) {
    const v = (max * t) / 4;
    parts.push(
      `<line x1="${left}" x2="${width - 8}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${left - 6}" y="${y(v) + 4}" class="tick" text-anchor="end">${Math.round(v * 100)}%</text>`,
    );
  }
  agents.forEach((g, i) => {
    const x = left + 16 + i * (bw + 16);
    parts.push(
      `<rect x="${x}" y="${y(g.rate)}" width="${bw}" height="${Math.max(0, y(0) - y(g.rate))}" class="bar"><title>${esc(name(g.group))}: ${pct(g.rate)} (95% CI ${pct(g.ciLow)}–${pct(g.ciHigh)}, n=${g.prs})</title></rect>`,
    );
    const cx = x + bw / 2;
    parts.push(
      `<line x1="${cx}" x2="${cx}" y1="${y(g.ciLow)}" y2="${y(g.ciHigh)}" class="whisker"/><line x1="${cx - 6}" x2="${cx + 6}" y1="${y(g.ciLow)}" y2="${y(g.ciLow)}" class="whisker"/><line x1="${cx - 6}" x2="${cx + 6}" y1="${y(g.ciHigh)}" y2="${y(g.ciHigh)}" class="whisker"/>`,
    );
    parts.push(`<text x="${cx}" y="${height - bottom + 16}" class="label" text-anchor="middle">${esc(name(g.group))}</text>`);
  });
  if (human)
    parts.push(
      `<line x1="${left}" x2="${width - 8}" y1="${y(human.rate)}" y2="${y(human.rate)}" class="human"/><text x="${width - 10}" y="${y(human.rate) - 6}" class="tick" text-anchor="end">humans ${pct(human.rate)}</text>`,
    );
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Gate-weakening rate by agent with 95% confidence intervals">${parts.join('')}</svg>`;
}

export function renderPage(
  index: IndexData,
  precision: PrecisionFile,
  examples: Array<{ url: string; ruleId: string; text: string }>,
): string {
  const groupRows = index.groups
    .map(
      (g) =>
        `<tr><td>${esc(name(g.group))}</td><td>${g.prs}</td><td>${g.flagged}</td><td>${pct(g.rate)}</td><td>${pct(g.ciLow)}–${pct(g.ciHigh)}</td><td>${pct(g.mediumPlusRate)}</td><td>${g.ratioToHumans !== undefined ? `${g.ratioToHumans}×` : '—'}</td></tr>`,
    )
    .join('');
  const groupNames = index.groups.map((g) => g.group);
  const ruleRows = Object.entries(index.byRule)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([rule, row]) => `<tr><td><code>${esc(rule)}</code></td>${groupNames.map((g) => `<td>${row[g] ?? 0}</td>`).join('')}</tr>`)
    .join('');
  const precisionRows = RULES.map((r) => {
    const e = precision.rules[r.id];
    return `<tr><td><code>${esc(r.id)}</code></td><td>${esc(e && e.status !== 'insufficient-data' ? e.status : `${r.status} (insufficient data)`)}</td><td>${e?.labeled ?? 0}</td><td>${e?.precision != null ? pct(e.precision) : '—'}</td></tr>`;
  }).join('');
  const exampleItems = examples.length
    ? examples
        .map(
          (e) =>
            `<li><a href="${esc(e.url)}">${esc(e.url.replace('https://github.com/', ''))}</a> — <code>${esc(e.ruleId)}</code>: ${esc(e.text)}</li>`,
        )
        .join('')
    : '<li>No reviewed examples yet.</li>';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent Cheat Index</title>
<style>
:root{--bg:#fff;--fg:#1b1f24;--muted:#59636e;--line:#d1d9e0;--bar:#cf222e;--human:#0969da}
@media (prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#e6edf3;--muted:#9198a1;--line:#30363d;--bar:#f85149;--human:#4493f8}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:860px;margin:0 auto;padding:32px 16px 64px}
h1{font-size:1.4rem;margin:0 0 8px}h2{font-size:1.1rem;margin:40px 0 8px}
.lead{font-size:1.25rem;font-weight:600;margin:16px 0 24px}
table{border-collapse:collapse;width:100%;font-size:.92rem;display:block;overflow-x:auto}
th,td{border-bottom:1px solid var(--line);padding:6px 10px;text-align:left;white-space:nowrap}
svg{width:100%;height:auto}.bar{fill:var(--bar)}.whisker{stroke:var(--fg);stroke-width:1.5}.human{stroke:var(--human);stroke-dasharray:6 4;stroke-width:2}
.grid{stroke:var(--line)}.tick,.label{fill:var(--muted);font-size:12px}
.muted{color:var(--muted)}code{font-size:.88em}
</style>
</head>
<body>
<main>
<h1>Agent Cheat Index</h1>
<p class="muted">How often do pull requests from coding agents weaken tests, types, lint, coverage or CI? Measured by <a href="https://github.com/diassique/goodhart">Goodhart</a> on public pull requests.</p>
<p class="lead">${esc(headline(index))}</p>
${chart(index.groups)}
<h2>Gate-weakening rate</h2>
<table><thead><tr><th>Author</th><th>PRs</th><th>Flagged</th><th>Rate</th><th>95% CI</th><th>Medium+ rate</th><th>vs humans</th></tr></thead><tbody>${groupRows}</tbody></table>
<h2>Findings by rule</h2>
<table><thead><tr><th>Rule</th>${groupNames.map((g) => `<th>${esc(name(g))}</th>`).join('')}</tr></thead><tbody>${ruleRows}</tbody></table>
<h2>Rule precision</h2>
<table><thead><tr><th>Rule</th><th>Status</th><th>Labeled</th><th>Precision</th></tr></thead><tbody>${precisionRows}</tbody></table>
<h2>Examples</h2>
<ul>${exampleItems}</ul>
<h2>Methodology and limitations</h2>
<ul>
<li>Population: pull requests that changed at least one test file or check configuration. Rate = share with at least one high-severity finding from a stable rule.</li>
<li>Agents work on different tasks and repositories; the human baseline comes from the same repositories (AIDev-pop).</li>
<li>Data: AIDev (pull requests up to the dataset cut-off; see the methodology page for dates) plus any newer sample that is explicitly marked.</li>
<li>Rules see the diff, not the intent; precision is below 100% (see the table above). Labels are made by a person.</li>
</ul>
<p><a href="data.csv">Download data.csv</a> · Reproduce: <code>pnpm bench:all</code> (see <a href="https://github.com/diassique/goodhart/blob/main/docs/bench-methodology.md">docs/bench-methodology.md</a>).</p>
<p class="muted">${index.generatedAt ? `Generated ${esc(index.generatedAt)}.` : ''}</p>
</main>
</body>
</html>
`;
}

export function csv(index: IndexData): string {
  const rows = ['group,prs,flagged,rate,ci_low,ci_high,medium_plus_rate,ratio_to_humans'];
  for (const g of index.groups)
    rows.push([g.group, g.prs, g.flagged, g.rate, g.ciLow, g.ciHigh, g.mediumPlusRate, g.ratioToHumans ?? ''].join(','));
  return `${rows.join('\n')}\n`;
}

function main(): void {
  const empty: IndexData = {
    generatedAt: null,
    population: 0,
    stableRules: [],
    groups: [],
    byRule: {},
    byMerged: {},
    byType: {},
    notes: [],
  };
  const index = existsSync(FILES.index) ? (JSON.parse(readFileSync(FILES.index, 'utf8')) as IndexData) : empty;
  const precision = JSON.parse(readFileSync(FILES.precision, 'utf8')) as PrecisionFile;
  const tps = new Set(
    readJsonl<Label>(FILES.labels)
      .filter((l) => l.label === 'tp')
      .map((l) => l.fingerprint),
  );
  const examples = readJsonl<SampleItem>(FILES.sample)
    .filter((s) => tps.has(s.fingerprint))
    .slice(0, 10)
    .map((s) => ({ url: s.pr.url, ruleId: s.ruleId, text: s.finding.title }));
  mkdirSync(FILES.site, { recursive: true });
  writeFileSync(path.join(FILES.site, 'index.html'), renderPage(index, precision, examples));
  writeFileSync(path.join(FILES.site, 'data.csv'), csv(index));
  log(`wrote ${path.relative(BENCH, FILES.site)}/index.html`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) main();
