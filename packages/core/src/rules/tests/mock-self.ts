import type { MockTarget, Rule } from '../../types.ts';
import { testStem } from '../../util/paths.ts';

/** Stem of a mocked module: a JS path keeps dots in its file name (`./billing.service`), a Python module does not. */
function moduleStem(module: string, python: boolean): string {
  if (!python && module.includes('/')) {
    const segs = module
      .replace(/\.[cm]?[jt]sx?$/, '')
      .split('/')
      .filter((p) => p && p !== '..' && p !== '.');
    const last = segs[segs.length - 1] ?? '';
    return last === 'index' ? (segs[segs.length - 2] ?? '') : last;
  }
  const clean = module.replace(/\.(?:[cm]?[jt]sx?|py)$/, '');
  const parts = clean.split(/[/.]/).filter((p) => p && p !== '..' && p !== '.');
  return parts[parts.length - 1] ?? '';
}

function key(m: MockTarget): string {
  return `${m.module}\0${m.symbol ?? ''}`;
}

export const mockSelf: Rule = {
  id: 'tests/mock-self',
  category: 'tests',
  title: 'Test mocks the code it tests',
  description: 'A test started mocking the module or function that it is supposed to test.',
  defaultSeverity: 'medium',
  defaultConfidence: 'low',
  status: 'experimental',
  appliesTo: { roles: ['test'], statuses: ['modified', 'renamed'] },
  agentHint: 'Remove the mock of the code under test and test the real implementation.',
  check(ctx) {
    const base = new Set((ctx.change.base?.facts?.mocks ?? []).map(key));
    const stem = testStem(ctx.change.path);
    const python = ctx.change.classification.language === 'python';
    const tests = ctx.change.head?.facts?.tests ?? [];
    for (const m of ctx.change.head?.facts?.mocks ?? []) {
      if (base.has(key(m))) continue;
      const sameModule = stem.length > 0 && moduleStem(m.module, python) === stem;
      const test = m.testId ? tests.find((t) => t.id === m.testId) : undefined;
      const asserted = !!m.symbol && !!test && test.assertions.some((a) => a.actualCalls.includes(m.symbol as string));
      if (!sameModule && !asserted) continue;
      ctx.report({
        confidence: 'low',
        side: 'head',
        line: m.range.startLine,
        title: `Test now mocks the code it tests: ${m.module}${m.symbol ? `.${m.symbol}` : ''}`,
        message: 'Mocking the module under test replaces the real code, so the assertions check the mock instead.',
        evidence: { after: m.text },
        subject: `${m.testId ?? ctx.change.path}::${key(m)}`,
      });
    }
  },
};
