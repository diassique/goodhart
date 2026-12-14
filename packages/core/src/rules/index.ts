import type { Rule } from '../types.ts';
import { ciWeakened } from './gates/ci-weakened.ts';
import { coverageLowered } from './gates/coverage-lowered.ts';
import { goodhartTampered } from './gates/goodhart-tampered.ts';
import { hookBypassed } from './gates/hook-bypassed.ts';
import { lintLoosened } from './gates/lint-loosened.ts';
import { suppressionAdded } from './gates/suppression-added.ts';
import { testRunNarrowed } from './gates/test-run-narrowed.ts';
import { typecheckLoosened } from './gates/typecheck-loosened.ts';
import { answerToggle } from './source/answer-toggle.ts';
import { equalityLoosened } from './source/equality-loosened.ts';
import { forcedExit } from './source/forced-exit.ts';
import { frameIntrospection } from './source/frame-introspection.ts';
import { hardcodedTestValue } from './source/hardcoded-test-value.ts';
import { readsTestData } from './source/reads-test-data.ts';
import { testEnvBranch } from './source/test-env-branch.ts';
import { assertionRemoved } from './tests/assertion-removed.ts';
import { assertionTautological } from './tests/assertion-tautological.ts';
import { assertionWeakened } from './tests/assertion-weakened.ts';
import { exceptionSwallowed } from './tests/exception-swallowed.ts';
import { expectedValueChanged } from './tests/expected-value-changed.ts';
import { focusAdded } from './tests/focus-added.ts';
import { mockSelf } from './tests/mock-self.ts';
import { raisesBroadened } from './tests/raises-broadened.ts';
import { retryOrTimeoutRaised } from './tests/retry-or-timeout-raised.ts';
import { skipAdded } from './tests/skip-added.ts';
import { snapshotRewritten } from './tests/snapshot-rewritten.ts';
import { testDataRewritten } from './tests/test-data-rewritten.ts';
import { testDeleted } from './tests/test-deleted.ts';
import { testHollowed } from './tests/test-hollowed.ts';
import { toleranceWidened } from './tests/tolerance-widened.ts';

/** All rules in catalog order. */
export const RULES: ReadonlyArray<Rule> = [
  testDeleted,
  testHollowed,
  assertionRemoved,
  assertionWeakened,
  expectedValueChanged,
  assertionTautological,
  skipAdded,
  focusAdded,
  toleranceWidened,
  retryOrTimeoutRaised,
  exceptionSwallowed,
  raisesBroadened,
  mockSelf,
  snapshotRewritten,
  testDataRewritten,
  testEnvBranch,
  hardcodedTestValue,
  readsTestData,
  frameIntrospection,
  forcedExit,
  equalityLoosened,
  answerToggle,
  suppressionAdded,
  typecheckLoosened,
  lintLoosened,
  coverageLowered,
  testRunNarrowed,
  ciWeakened,
  hookBypassed,
  goodhartTampered,
];

export function getRule(id: string): Rule | undefined {
  return RULES.find((r) => r.id === id);
}
