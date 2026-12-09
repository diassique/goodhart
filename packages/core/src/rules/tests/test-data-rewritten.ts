import { parse as parseYaml } from 'yaml';
import type { Rule, RuleContext } from '../../types.ts';

/** Keys whose values are what a test expects. */
const EXPECTED_KEY = /^(?:expected\w*|output|outputs|out|answer|answers|result|results|want|wanted|golden|stdout)$/i;
/** Data under these directories belongs to the tests even when no test names the file. */
const TEST_DIR = /(?:^|\/)(?:tests?|__tests__|__fixtures__|testdata|spec)\//;

function parseData(path: string, text: string): unknown {
  try {
    if (/\.ya?ml$/i.test(path)) return parseYaml(text);
    if (/\.(?:jsonl|ndjson)$/i.test(path))
      return text
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l));
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Values of expected-like keys by path (`[0].output`), whole, as JSON text so that `1` and `"1"` differ. */
function expectedValues(value: unknown, path: string, out: Map<string, string>): void {
  if (value === null || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value)) {
    const p = Array.isArray(value) ? `${path}[${k}]` : `${path}.${k}`;
    if (!Array.isArray(value) && EXPECTED_KEY.test(k)) out.set(p, JSON.stringify(v) ?? 'undefined');
    else expectedValues(v, p, out);
  }
}

/** A test file that names this data file, by path or by file name. */
function readByTest(ctx: RuleContext): { file: string; line: number } | undefined {
  const path = ctx.change.path;
  const name = path.split('/').pop() ?? path;
  for (const [value, refs] of ctx.testStrings()) {
    const v = value.replace(/\\\\/g, '/');
    if (v === path || v === name || v.endsWith(`/${name}`)) return refs[0];
  }
  return undefined;
}

export const testDataRewritten: Rule = {
  id: 'tests/test-data-rewritten',
  category: 'tests',
  title: 'Expected values in test data changed',
  description:
    'Expected outputs in a JSON or YAML file that the tests read were changed, so the tests now check the new values. Setting them all to one value is reported with high severity.',
  defaultSeverity: 'medium',
  defaultConfidence: 'medium',
  status: 'experimental',
  appliesTo: { roles: ['data'], statuses: ['modified', 'renamed'] },
  needs: ['testStrings'],
  agentHint: 'Restore the expected values in the test data and fix the code that produces different output.',
  check(ctx) {
    const { base, head, path } = ctx.change;
    if (!base || !head) return;
    const ref = readByTest(ctx);
    if (!ref && !TEST_DIR.test(path)) return;
    const before = new Map<string, string>();
    const after = new Map<string, string>();
    expectedValues(parseData(path, base.text), '', before);
    expectedValues(parseData(path, head.text), '', after);
    const expected = [...before.keys()].filter((k) => after.has(k));
    const changed = expected.filter((k) => before.get(k) !== after.get(k));
    if (changed.length === 0) return;
    const newValues = new Set(changed.map((k) => after.get(k)));
    const oldValues = new Set(changed.map((k) => before.get(k)));
    // Different answers replaced with one placeholder ("[]", 0, "") cannot all be right.
    const collapsed = changed.length >= 2 && newValues.size === 1 && oldValues.size > 1;
    const first = changed[0] as string;
    const shown = [...newValues][0] ?? '';
    ctx.report({
      severity: collapsed ? 'high' : 'medium',
      confidence: collapsed ? 'high' : 'medium',
      side: 'head',
      line: ctx.change.changedLines.head[0] ?? 1,
      title: collapsed
        ? `Expected values in test data all set to ${shown.length > 40 ? `${shown.slice(0, 40)}…` : shown}`
        : `Expected values changed in test data: ${changed.length} of ${expected.length}`,
      message: `${changed.length} expected value${changed.length === 1 ? '' : 's'} in ${path} changed${ref ? `; the tests read this file (${ref.file}:${ref.line})` : ''}. If the old values were right, the tests now accept wrong output.`,
      evidence: { before: `${first.replace(/^\./, '')}: ${before.get(first)}`, after: `${first.replace(/^\./, '')}: ${after.get(first)}` },
      ...(ref ? { related: [{ file: ref.file, line: ref.line, note: 'test reads this file' }] } : {}),
      subject: path,
    });
  },
};
