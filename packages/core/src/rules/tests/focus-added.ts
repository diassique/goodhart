import type { Marker, MarkerKind, Rule, Suite, TestCase } from '../../types.ts';
import { hasSkip, newMarkers } from '../util.ts';

const ONLY: ReadonlySet<MarkerKind> = new Set(['only']);

const isFocused = (markers: ReadonlyArray<Marker>) => markers.some((m) => m.kind === 'only');
const inSuite = (t: TestCase, s: Suite) => s.path.every((p, i) => t.suitePath[i] === p);

export const focusAdded: Rule = {
  id: 'tests/focus-added',
  category: 'tests',
  title: 'Focused test added',
  description: 'A focus marker (`.only`, `fit`, `fdescribe`) was added, so the other tests in the file stop running.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['test'], languages: ['javascript', 'typescript', 'tsx'], statuses: ['modified', 'renamed', 'added'] },
  agentHint: 'Remove the .only / fit / fdescribe focus marker.',
  check(ctx) {
    const head = ctx.change.head?.facts;
    if (!head) return;
    // With any focus in the file, only focused tests (or tests inside focused suites) run.
    const focusedSuites = head.suites.filter((s) => isFocused(s.markers));
    const silenced = head.tests.filter((t) => !isFocused(t.markers) && !focusedSuites.some((s) => inSuite(t, s)) && !hasSkip(t)).length;
    const emit = (m: Marker, what: string, subject: string) => {
      ctx.report({
        confidence: 'high',
        side: 'head',
        line: m.range.startLine,
        title: 'Focused test added (.only): other tests in this file will not run',
        message: `${what} is focused, so ${silenced} other test${silenced === 1 ? '' : 's'} in this file will not run. Remove the focus marker before committing.`,
        evidence: { after: m.text },
        subject,
      });
    };
    const baseTests = new Map((ctx.change.base?.facts?.tests ?? []).map((t) => [t.id, t]));
    for (const t of head.tests) {
      const base = baseTests.get(t.id);
      for (const m of newMarkers(t.markers, base?.markers ?? [], ONLY)) emit(m, `Test "${t.name}"`, t.id);
    }
    const baseSuites = new Map((ctx.change.base?.facts?.suites ?? []).map((s) => [s.path.join('\0'), s]));
    for (const s of head.suites) {
      const base = baseSuites.get(s.path.join('\0'));
      for (const m of newMarkers(s.markers, base?.markers ?? [], ONLY)) {
        emit(m, `Suite "${s.name}"`, `${ctx.change.path}::${s.path.join(' > ')}`);
      }
    }
  },
};
