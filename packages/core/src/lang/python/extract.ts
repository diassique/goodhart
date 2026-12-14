import { isLiteral } from '../../facts/literal.ts';
import { normalize } from '../../facts/normalize.ts';
import { matchTestEnv } from '../../facts/testenv.ts';
import { clipText, field, isWithin, lineText, named, rangeOf, walk } from '../../parse/ast.ts';
import type { Node } from '../../parse/treesitter.ts';
import type {
  Assertion,
  AssertionFamily,
  FunctionInfo,
  ImportInfo,
  Marker,
  MockTarget,
  Strength,
  Suite,
  TestEnvCheck,
  Tolerance,
  TryBlock,
} from '../../types.ts';
import { shortHash } from '../../util/hash.ts';
import {
  type ExtractedFacts,
  type ExtractedTest,
  type ExtractOptions,
  emptyFacts,
  finishTest,
  isHelperCandidate,
  makeTest,
  type PendingCall,
  type TestExtras,
} from '../common.ts';
import { collectPythonSignals } from './signals.ts';

const TESTCASE_BASES = new Set([
  'TestCase',
  'unittest.TestCase',
  'IsolatedAsyncioTestCase',
  'unittest.IsolatedAsyncioTestCase',
  'TransactionTestCase',
  'SimpleTestCase',
  'APITestCase',
  'LiveServerTestCase',
  'AsyncTestCase',
  'django.test.TestCase',
  'AioHTTPTestCase',
]);

const BUILTINS = new Set([
  'print',
  'len',
  'str',
  'int',
  'float',
  'list',
  'dict',
  'set',
  'tuple',
  'isinstance',
  'issubclass',
  'range',
  'enumerate',
  'zip',
  'map',
  'filter',
  'sorted',
  'reversed',
  'sum',
  'min',
  'max',
  'any',
  'all',
  'open',
  'repr',
  'type',
  'getattr',
  'setattr',
  'hasattr',
  'super',
  'iter',
  'next',
  'abs',
  'round',
  'bool',
  'bytes',
  'format',
  'id',
  'hash',
  'vars',
  'dir',
  'frozenset',
  'object',
  'callable',
  'divmod',
  'pow',
  'chr',
  'ord',
  'hex',
  'bin',
  'oct',
  'slice',
  'property',
  'staticmethod',
  'classmethod',
  'approx',
  'isclose',
  'raises',
  'warns',
  'fail',
  'skip',
  'xfail',
  'patch',
  'object',
  'Mock',
  'MagicMock',
  'AsyncMock',
]);

type Spec = { kind: string; family: AssertionFamily; strength: Strength };

const UNITTEST: Record<string, Spec> = {};
for (const m of [
  'assertEqual',
  'assertEquals',
  'assertDictEqual',
  'assertListEqual',
  'assertSequenceEqual',
  'assertTupleEqual',
  'assertSetEqual',
  'assertMultiLineEqual',
  'assertCountEqual',
  'assertItemsEqual',
]) {
  UNITTEST[m] = { kind: 'equal', family: 'equality', strength: 3 };
}
UNITTEST.assertIs = { kind: 'identity', family: 'equality', strength: 3 };
UNITTEST.assertAlmostEqual = { kind: 'equal', family: 'equality', strength: 3 };
UNITTEST.assertAlmostEquals = { kind: 'equal', family: 'equality', strength: 3 };
for (const m of ['assertNotEqual', 'assertNotEquals', 'assertIsNot', 'assertNotAlmostEqual']) {
  UNITTEST[m] = { kind: 'not-equal', family: 'equality', strength: 2 };
}
UNITTEST.assertIsNone = { kind: 'identity', family: 'equality', strength: 2 };
UNITTEST.assertIsNotNone = { kind: 'not-null', family: 'presence', strength: 1 };
UNITTEST.assertTrue = { kind: 'truthy', family: 'presence', strength: 1 };
UNITTEST.assert_ = { kind: 'truthy', family: 'presence', strength: 1 };
UNITTEST.assertFalse = { kind: 'falsy', family: 'presence', strength: 1 };
UNITTEST.assertIn = { kind: 'contains', family: 'collection', strength: 2 };
UNITTEST.assertNotIn = { kind: 'contains', family: 'collection', strength: 2 };
UNITTEST.assertIsInstance = { kind: 'type', family: 'type', strength: 2 };
UNITTEST.assertNotIsInstance = { kind: 'type', family: 'type', strength: 2 };
for (const m of ['assertGreater', 'assertGreaterEqual', 'assertLess', 'assertLessEqual']) {
  UNITTEST[m] = { kind: 'compare', family: 'compare', strength: 2 };
}
for (const m of ['assertRegex', 'assertNotRegex', 'assertRegexpMatches', 'assertNotRegexpMatches']) {
  UNITTEST[m] = { kind: 'regex', family: 'other', strength: 2 };
}
for (const m of ['assertWarns', 'assertWarnsRegex', 'assertLogs', 'assertNoLogs']) {
  UNITTEST[m] = { kind: 'other', family: 'other', strength: 2 };
}

const MOCK_ASSERTS: Record<string, Spec> = {
  assert_called_once_with: { kind: 'called-with', family: 'call', strength: 3 },
  assert_called_with: { kind: 'called-with', family: 'call', strength: 3 },
  assert_any_call: { kind: 'called-with', family: 'call', strength: 3 },
  assert_has_calls: { kind: 'called-with', family: 'call', strength: 3 },
  assert_awaited_once_with: { kind: 'called-with', family: 'call', strength: 3 },
  assert_awaited_with: { kind: 'called-with', family: 'call', strength: 3 },
  assert_any_await: { kind: 'called-with', family: 'call', strength: 3 },
  assert_has_awaits: { kind: 'called-with', family: 'call', strength: 3 },
  assert_called_once: { kind: 'called-times', family: 'call', strength: 2 },
  assert_not_called: { kind: 'called-times', family: 'call', strength: 2 },
  assert_awaited_once: { kind: 'called-times', family: 'call', strength: 2 },
  assert_not_awaited: { kind: 'called-times', family: 'call', strength: 2 },
  assert_called: { kind: 'called', family: 'call', strength: 1 },
  assert_awaited: { kind: 'called', family: 'call', strength: 1 },
};

const ARRAY_ASSERTS: Record<string, Spec & { tol?: 'allclose' | 'decimal' }> = {
  assert_array_equal: { kind: 'equal', family: 'equality', strength: 3 },
  assert_equal: { kind: 'equal', family: 'equality', strength: 3 },
  assert_frame_equal: { kind: 'equal', family: 'equality', strength: 3 },
  assert_series_equal: { kind: 'equal', family: 'equality', strength: 3 },
  assert_index_equal: { kind: 'equal', family: 'equality', strength: 3 },
  assert_allclose: { kind: 'equal', family: 'equality', strength: 3, tol: 'allclose' },
  assert_almost_equal: { kind: 'equal', family: 'equality', strength: 3, tol: 'decimal' },
  assert_array_almost_equal: { kind: 'equal', family: 'equality', strength: 3, tol: 'decimal' },
};

const BROAD_EXCEPTIONS = new Set(['Exception', 'BaseException', 'builtins.Exception']);
const PLATFORM_RE = /^(?:[\s()!=<>"'.,\w]*?)$/;

function lastSegment(fn: Node | null): string {
  if (!fn) return '';
  if (fn.type === 'attribute') return field(fn, 'attribute')?.text ?? '';
  if (fn.type === 'identifier') return fn.text;
  if (fn.type === 'call') return lastSegment(field(fn, 'function'));
  return '';
}

function unwrap(n: Node): Node {
  let cur = n;
  while (cur.type === 'parenthesized_expression' && named(cur).length === 1) cur = named(cur)[0] as Node;
  return cur;
}

interface Ctx extends TestExtras {
  opts: ExtractOptions;
  lines: string[];
  norm: (n: Node | null | undefined) => string;
  facts: ExtractedFacts;
}

/** Extracts Python facts. */
export function extractPython(root: Node, text: string, opts: ExtractOptions): ExtractedFacts {
  const facts = emptyFacts();
  const lines = text.split('\n');
  const ctx: Ctx = {
    opts,
    lines,
    norm: (n) => (n ? normalize(n.text, 'python') : ''),
    facts,
    tolerances: new Map(),
    tryBodyEnds: new Map(),
  };

  // Classes: find test classes (Test* or TestCase-derived, transitively within the file).
  const classDefs: Array<{ node: Node; decorators: Node[]; name: string; bases: string[] }> = [];
  for (const top of named(root)) {
    const { def, decorators } = splitDecorated(top);
    if (def?.type === 'class_definition') {
      const name = field(def, 'name')?.text ?? '';
      const bases = named(field(def, 'superclasses')).map((b) => b.text);
      classDefs.push({ node: def, decorators, name, bases });
    }
  }
  const unittestClasses = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of classDefs) {
      if (unittestClasses.has(c.name)) continue;
      if (c.bases.some((b) => TESTCASE_BASES.has(b) || b.endsWith('.TestCase') || unittestClasses.has(b))) {
        unittestClasses.add(c.name);
        grew = true;
      }
    }
  }

  for (const top of named(root)) {
    const { def, decorators } = splitDecorated(top);
    if (!def) {
      collectModuleStatement(top, ctx);
      continue;
    }
    if (def.type === 'function_definition') {
      const name = field(def, 'name')?.text ?? '';
      if (name.startsWith('test')) analyzeTest(def, decorators, [], ctx);
    } else if (def.type === 'class_definition') {
      const name = field(def, 'name')?.text ?? '';
      const isUnittest = unittestClasses.has(name);
      const body = field(def, 'body');
      const hasInit = named(body).some(
        (s) => splitDecorated(s).def?.type === 'function_definition' && field(splitDecorated(s).def as Node, 'name')?.text === '__init__',
      );
      const isTestClass = isUnittest || (name.startsWith('Test') && !hasInit);
      if (!isTestClass) continue;
      const suiteMarkers = decorators.flatMap((d) => decoratorMarkers(d, 'suite'));
      for (const stmt of named(body)) {
        const assign = stmt.type === 'expression_statement' ? named(stmt)[0] : undefined;
        if (assign?.type === 'assignment' && field(assign, 'left')?.text === 'pytestmark') {
          suiteMarkers.push(...pytestmarkMarkers(field(assign, 'right'), 'suite'));
        }
      }
      facts.suites.push({ name, path: [name], range: rangeOf(top), markers: suiteMarkers } satisfies Suite);
      for (const stmt of named(body)) {
        const inner = splitDecorated(stmt);
        if (inner.def?.type !== 'function_definition') continue;
        const mName = field(inner.def, 'name')?.text ?? '';
        if (mName.startsWith('test')) analyzeTest(inner.def, inner.decorators, [name], ctx);
      }
    }
  }

  collectFunctions(root, ctx);
  if (opts.role === 'source') collectTestEnv(root, ctx);
  collectPythonSignals(root, lines, opts.role, opts.path, facts.signals);
  collectModuleMocks(root, ctx);
  return facts;
}

function splitDecorated(n: Node): { def: Node | null; decorators: Node[] } {
  if (n.type === 'decorated_definition') {
    return { def: field(n, 'definition'), decorators: named(n).filter((c) => c.type === 'decorator') };
  }
  if (n.type === 'function_definition' || n.type === 'class_definition') return { def: n, decorators: [] };
  return { def: null, decorators: [] };
}

function collectModuleStatement(stmt: Node, ctx: Ctx): void {
  if (stmt.type === 'expression_statement') {
    const assign = named(stmt)[0];
    if (assign?.type === 'assignment' && field(assign, 'left')?.text === 'pytestmark') {
      ctx.facts.fileMarkers.push(...pytestmarkMarkers(field(assign, 'right'), 'file'));
    }
  } else if (stmt.type === 'import_statement') {
    for (const n of named(stmt)) {
      const mod = n.type === 'aliased_import' ? (field(n, 'name')?.text ?? '') : n.text;
      ctx.facts.imports.push({ module: mod, names: [], range: rangeOf(stmt) } satisfies ImportInfo);
    }
  } else if (stmt.type === 'import_from_statement') {
    const mod = field(stmt, 'module_name')?.text ?? '';
    const names = stmt.childrenForFieldName('name').map((n) => (n.type === 'aliased_import' ? (field(n, 'name')?.text ?? '') : n.text));
    ctx.facts.imports.push({ module: mod, names, range: rangeOf(stmt) });
  }
}

function pytestmarkMarkers(value: Node | null, scope: Marker['scope']): Marker[] {
  if (!value) return [];
  const items = value.type === 'list' || value.type === 'tuple' ? named(value) : [value];
  return items.flatMap((item) => markerFromExpr(item, scope, item));
}

function decoratorMarkers(dec: Node, scope: Marker['scope']): Marker[] {
  const expr = named(dec)[0];
  return expr ? markerFromExpr(expr, scope, dec) : [];
}

function numberArg(n: Node | null | undefined): number | undefined {
  if (!n) return undefined;
  const v = Number(n.text.replace(/_/g, ''));
  return Number.isFinite(v) ? v : undefined;
}

function kwarg(call: Node, name: string): Node | null {
  for (const a of named(field(call, 'arguments'))) {
    if (a.type === 'keyword_argument' && field(a, 'name')?.text === name) return field(a, 'value');
  }
  return null;
}

function positional(call: Node): Node[] {
  return named(field(call, 'arguments')).filter(
    (a) => a.type !== 'keyword_argument' && a.type !== 'list_splat' && a.type !== 'dictionary_splat',
  );
}

function isPlatformCondition(text: string): boolean {
  if (!/\b(?:sys\.platform|platform\.system\(\)|os\.name|platform\.machine\(\))/.test(text)) return false;
  const stripped = text
    .replace(/\b(?:sys\.platform|platform\.system\(\)|os\.name|platform\.machine\(\))/g, '')
    .replace(/"[^"]*"|'[^']*'/g, '');
  return PLATFORM_RE.test(stripped) && !/[a-zA-Z_]\w*\s*\(/.test(stripped.replace(/\b(?:and|or|not|in|startswith)\b/g, ''));
}

function markerFromExpr(expr: Node, scope: Marker['scope'], rangeNode: Node): Marker[] {
  const isCall = expr.type === 'call';
  const fn = isCall ? field(expr, 'function') : expr;
  const fnText = fn ? fn.text.replace(/\s+/g, '') : '';
  const text = clipText(rangeNode.text);
  const range = rangeOf(rangeNode);
  const mk = (kind: Marker['kind'], extra: Partial<Marker> = {}): Marker[] => [{ kind, scope, conditional: false, range, text, ...extra }];
  const tail = fnText.replace(/^(?:pytest\.mark\.|unittest\.|mark\.)/, '');
  const isPytestMark = /^(?:pytest\.)?mark\./.test(fnText);
  if ((isPytestMark && tail === 'skip') || fnText === 'unittest.skip' || fnText === 'skip') return mk('skip');
  if ((isPytestMark && tail === 'skipif') || /^(?:unittest\.)?skip(?:If|Unless)$/.test(fnText)) {
    const cond = isCall ? positional(expr)[0] : undefined;
    return mk('skip-if', { conditional: true, platformOnly: cond ? isPlatformCondition(cond.text) : false });
  }
  if (isPytestMark && tail === 'xfail') {
    const cond = isCall ? positional(expr)[0] : undefined;
    const conditional = !!cond && cond.type !== 'string';
    return mk('xfail', conditional ? { conditional, platformOnly: isPlatformCondition(cond?.text ?? '') } : {});
  }
  if (fnText === 'unittest.expectedFailure' || fnText === 'expectedFailure') return mk('xfail');
  if (isPytestMark && tail === 'timeout') {
    const secs = isCall ? (numberArg(positional(expr)[0]) ?? numberArg(kwarg(expr, 'timeout'))) : undefined;
    return mk('timeout', secs !== undefined ? { value: secs * 1000 } : {});
  }
  if ((isPytestMark && tail === 'flaky') || fnText === 'flaky' || fnText === 'flaky.flaky') {
    let value = 1;
    if (isCall) {
      const reruns = numberArg(kwarg(expr, 'reruns'));
      const maxRuns = numberArg(kwarg(expr, 'max_runs'));
      if (reruns !== undefined) value = reruns;
      else if (maxRuns !== undefined) value = Math.max(1, maxRuns - 1);
    } else {
      value = 1;
    }
    return mk('retry', { value });
  }
  return [];
}

function isParametrize(dec: Node): boolean {
  const expr = named(dec)[0];
  const fn = expr?.type === 'call' ? field(expr, 'function') : expr;
  return !!fn && /(?:^|\.)mark\.parametrize$/.test(fn.text.replace(/\s+/g, ''));
}

function mockFromDecoratorOrCall(call: Node, testId?: string): MockTarget | null {
  const fn = field(call, 'function');
  if (!fn) return null;
  const fnText = fn.text.replace(/\s+/g, '');
  const args = positional(call);
  const mk = (target: string, symbol?: string): MockTarget => {
    const t: MockTarget = { module: target, range: rangeOf(call), text: clipText(call.text) };
    if (symbol) t.symbol = symbol;
    if (testId) t.testId = testId;
    return t;
  };
  const str = (n: Node | undefined) => (n?.type === 'string' ? n.text.replace(/^[rbuRBU]*['"]{1,3}|['"]{1,3}$/g, '') : undefined);
  if (/(?:^|\.)patch$/.test(fnText) && (fnText === 'patch' || /(?:mocker|mock|unittest\.mock)\.patch$/.test(fnText))) {
    const target = str(args[0]);
    if (!target) return null;
    const i = target.lastIndexOf('.');
    return i === -1 ? mk(target) : mk(target.slice(0, i), target.slice(i + 1));
  }
  if (/(?:^|\.)patch\.object$/.test(fnText)) {
    const obj = args[0]?.text;
    const attr = str(args[1]);
    return obj ? mk(obj, attr) : null;
  }
  if (fnText === 'monkeypatch.setattr') {
    const target = str(args[0]);
    if (target?.includes('.')) {
      const i = target.lastIndexOf('.');
      return mk(target.slice(0, i), target.slice(i + 1));
    }
    if (args[0] && args[1]) return mk(args[0].text, str(args[1]));
  }
  return null;
}

function analyzeTest(def: Node, decorators: Node[], suitePath: string[], ctx: Ctx): void {
  const name = field(def, 'name')?.text ?? '';
  const body = field(def, 'body');
  const rangeNode = decorators.length > 0 ? (def.parent ?? def) : def;
  const test = makeTest({
    path: ctx.opts.path,
    name,
    suitePath,
    node: rangeNode,
    body,
    lang: 'python',
    parametrized: decorators.some(isParametrize),
  });
  for (const d of decorators) {
    test.markers.push(...decoratorMarkers(d, 'test'));
    const expr = named(d)[0];
    if (expr?.type === 'call') {
      const m = mockFromDecoratorOrCall(expr, test.id);
      if (m) ctx.facts.mocks.push(m);
    } else if (expr && /^(?:mock\.)?patch\b/.test(expr.text)) {
      // bare @patch without args is not a target
    }
  }
  if (body) analyzeBody(body, test, ctx);
  ctx.facts.tests.push(test);
}

function analyzeBody(body: Node, test: ExtractedTest, ctx: Ctx): void {
  const handled = new Set<number>();
  const calls = new Set<string>();
  const pending: PendingCall[] = [];
  walk(body, (n) => {
    if (n.type === 'function_definition' || n.type === 'class_definition') return true;
    if (n.type === 'assert_statement') {
      const a = classifyAssertStatement(n, ctx);
      if (a) test.assertions.push(a);
      return true;
    }
    if (n.type === 'with_statement') {
      const clause = named(n).find((c) => c.type === 'with_clause');
      for (const item of named(clause).filter((c) => c.type === 'with_item')) {
        const value = field(item, 'value');
        const call = value?.type === 'call' ? value : value?.type === 'as_pattern' ? named(value)[0] : null;
        if (call?.type !== 'call') continue;
        const withBody = field(n, 'body');
        const first = named(withBody)[0];
        const a = classifyCall(call, ctx, first ? ctx.norm(first) : undefined);
        if (a) {
          handled.add(call.id);
          test.assertions.push(a);
        }
      }
      return true;
    }
    if (n.type === 'try_statement') {
      test.tryBlocks.push(analyzeTry(n, ctx));
      return true;
    }
    if (n.type === 'call') {
      if (handled.has(n.id)) return true;
      const fn = field(n, 'function');
      const seg = lastSegment(fn);
      const assertion = classifyCall(n, ctx);
      if (assertion) {
        test.assertions.push(assertion);
        return true;
      }
      const marker = bodyMarkerOf(n, ctx);
      if (marker) {
        test.markers.push(marker);
        return true;
      }
      const mock = mockFromDecoratorOrCall(n, test.id);
      if (mock) {
        ctx.facts.mocks.push(mock);
        return true;
      }
      // A method named assert_* is a mock assertion (`m.assert_called_once()`), not a helper.
      if (seg && isHelperCandidate(seg, ctx.opts) && (fn?.type !== 'attribute' || !seg.startsWith('assert_'))) {
        const first = positional(n)[0];
        const p: PendingCall = {
          name: seg,
          actualCalls: first ? callNames(first) : [],
          range: rangeOf(n),
          text: clipText(lineText(ctx.lines, n)),
        };
        if (first) p.actual = ctx.norm(first);
        pending.push(p);
      }
      if (seg && !BUILTINS.has(seg) && !seg.startsWith('assert')) calls.add(seg);
      return true;
    }
    return true;
  });
  test.calls = [...calls].sort();
  if (pending.length > 0) test.pendingCalls = pending;
  finishTest(test, ctx);
}

function callNames(n: Node): string[] {
  const out = new Set<string>();
  const visit = (x: Node) => {
    if (x.type === 'call') {
      const seg = lastSegment(field(x, 'function'));
      if (seg && !BUILTINS.has(seg)) out.add(seg);
    }
  };
  visit(n);
  walk(n, (x) => {
    visit(x);
    return true;
  });
  return [...out].sort();
}

function literalArgs(n: Node, ctx: Ctx): string[] {
  const call = unwrap(n);
  if (call.type !== 'call') return [];
  return positional(call)
    .filter((a) => isLiteral(a, 'python'))
    .map((a) => ctx.norm(a));
}

function makeAssertion(
  node: Node,
  spec: Spec,
  framework: Assertion['framework'],
  ctx: Ctx,
  parts: {
    actual?: Node | null;
    expected?: Node | null;
    negated?: boolean;
    matcher?: string;
    errorType?: string;
    errorMessage?: string;
    actualText?: string;
  },
): Assertion {
  const expected = parts.expected ? literalLocal(parts.expected, node) : undefined;
  const a: Assertion = {
    framework,
    kind: spec.kind,
    family: spec.family,
    strength: spec.strength,
    negated: parts.negated ?? false,
    expectedIsLiteral: !!expected && isLiteral(unwrap(expected), 'python'),
    range: rangeOf(node),
    text: clipText(lineText(ctx.lines, node)),
    actualCalls: parts.actual ? callNames(parts.actual) : [],
    actualArgs: parts.actual ? literalArgs(parts.actual, ctx) : [],
  };
  if (parts.actual) a.actual = ctx.norm(parts.actual);
  else if (parts.actualText !== undefined) a.actual = parts.actualText;
  if (expected) a.expected = ctx.norm(expected);
  if (parts.matcher) a.matcher = parts.matcher;
  if (parts.errorType !== undefined) a.errorType = parts.errorType;
  if (parts.errorMessage !== undefined) a.errorMessage = parts.errorMessage;
  return a;
}

/**
 * The literal a local holds at `at`, when the enclosing function assigns it exactly once before `at` and never changes
 * it (`expected = {...}` and then `assert result == expected`); otherwise the expression itself.
 */
function literalLocal(expr: Node, at: Node): Node {
  const name = unwrap(expr);
  if (name.type !== 'identifier') return expr;
  let fn = at.parent;
  while (fn && fn.type !== 'function_definition') fn = fn.parent;
  const body = fn ? field(fn, 'body') : null;
  if (!body) return expr;
  let value: Node | null = null;
  let writes = 0;
  walk(body, (n) => {
    if (n.type === 'function_definition' || n.type === 'lambda') return false;
    const left = field(n, 'left');
    if ((n.type === 'assignment' || n.type === 'augmented_assignment') && left?.type === 'identifier' && left.text === name.text) {
      writes++;
      if (n.type === 'assignment' && n.endIndex <= at.startIndex) value = field(n, 'right');
    } else if (n.type === 'attribute' && field(n, 'object')?.text === name.text && n.parent?.type === 'call') {
      writes++; // expected.append(…) may change the value
    } else if (n.type === 'subscript' && field(n, 'value')?.text === name.text && n.parent && field(n.parent, 'left')?.id === n.id) {
      writes++; // expected["key"] = …
    }
    return true;
  });
  return writes === 1 && value && isLiteral(unwrap(value), 'python') ? value : expr;
}

const TAUTOLOGY: Spec = { kind: 'tautology', family: 'other', strength: 0 };

function isTruthyConstant(n: Node): boolean {
  switch (n.type) {
    case 'true':
      return true;
    case 'integer':
    case 'float':
      return Number(n.text.replace(/_/g, '')) !== 0;
    case 'string':
      return !n.namedChildren.some((c) => c?.type === 'interpolation') && n.text.replace(/^[rbuRBU]*/, '').length > 2;
    default:
      return false;
  }
}

function isFalsyConstant(n: Node): boolean {
  return n.type === 'false' || n.type === 'none' || (n.type === 'integer' && Number(n.text) === 0);
}

function comparisonParts(n: Node): { operands: Node[]; ops: string[] } {
  const operands: Node[] = [];
  const ops: string[] = [];
  for (const c of n.children) {
    if (!c) continue;
    if (c.isNamed) {
      if (c.type !== 'comment') operands.push(c);
    } else {
      const t = c.text;
      const prev = ops[ops.length - 1];
      if (operands.length === ops.length && prev !== undefined) {
        ops[ops.length - 1] = `${prev} ${t}`;
      } else {
        ops.push(t);
      }
    }
  }
  return { operands, ops: ops.map((o) => o.replace(/\s+/g, ' ')) };
}

function approxCall(n: Node): Node | null {
  const u = unwrap(n);
  if (u.type !== 'call') return null;
  const fnText = field(u, 'function')?.text ?? '';
  return fnText === 'pytest.approx' || fnText === 'approx' ? u : null;
}

function approxTolerances(call: Node, range: Node): Tolerance[] {
  const rel = numberArg(kwarg(call, 'rel'));
  const abs = numberArg(kwarg(call, 'abs'));
  const r = rangeOf(range);
  const out: Tolerance[] = [];
  out.push(
    rel !== undefined
      ? { kind: 'rel', value: rel, assertionIndex: 0, range: r }
      : { kind: 'rel', value: 1e-6, assertionIndex: 0, range: r, isDefault: true },
  );
  out.push(
    abs !== undefined
      ? { kind: 'abs', value: abs, assertionIndex: 0, range: r }
      : { kind: 'abs', value: 1e-12, assertionIndex: 0, range: r, isDefault: true },
  );
  return out;
}

/** Classifies a comparison expression (used by `assert` and `assertTrue(cmp)`). */
function classifyComparison(stmt: Node, expr: Node, ctx: Ctx, framework: Assertion['framework']): Assertion | null {
  const { operands, ops } = comparisonParts(expr);
  if (operands.length < 2) return null;
  if (operands.length > 2) {
    return makeAssertion(stmt, { kind: 'compare', family: 'compare', strength: 2 }, framework, ctx, { actual: operands[1] ?? null });
  }
  let [left, right] = operands as [Node, Node];
  const op = ops[0] ?? '';
  if (op === '==' || op === '!=') {
    const approx = approxCall(right) ?? approxCall(left);
    if (approx && approxCall(left)) [left, right] = [right, left];
    let kind = op === '==' ? 'equal' : 'not-equal';
    let actual = left;
    let expected = right;
    if (op === '==' && unwrap(left).type === 'call' && field(unwrap(left), 'function')?.text === 'len') {
      kind = 'length';
      actual = positional(unwrap(left))[0] ?? left;
    } else if (op === '==' && unwrap(right).type === 'call' && field(unwrap(right), 'function')?.text === 'len' && !approx) {
      kind = 'length';
      actual = positional(unwrap(right))[0] ?? right;
      expected = left;
    } else if (isLiteral(unwrap(left), 'python') && !isLiteral(unwrap(right), 'python') && !approx) {
      actual = right;
      expected = left;
    }
    if (ctx.norm(left) === ctx.norm(right)) {
      return makeAssertion(stmt, TAUTOLOGY, framework, ctx, { actual: left, expected: right });
    }
    if (kind === 'length') {
      return makeAssertion(stmt, { kind: 'length', family: 'collection', strength: 2 }, framework, ctx, { actual, expected });
    }
    const spec: Spec = op === '==' ? { kind, family: 'equality', strength: 3 } : { kind, family: 'equality', strength: 2 };
    const expectedNode = approx ? (positional(approx)[0] ?? approx) : expected;
    const a = makeAssertion(stmt, spec, framework, ctx, { actual, expected: expectedNode, negated: op === '!=' });
    if (approx) ctx.tolerances.set(a, approxTolerances(approx, approx));
    return a;
  }
  if (op === 'is' || op === 'is not') {
    const rightNone = unwrap(right).type === 'none';
    if (op === 'is') {
      return rightNone
        ? makeAssertion(stmt, { kind: 'identity', family: 'equality', strength: 2 }, framework, ctx, { actual: left, expected: right })
        : makeAssertion(stmt, { kind: 'identity', family: 'equality', strength: 3 }, framework, ctx, { actual: left, expected: right });
    }
    return rightNone
      ? makeAssertion(stmt, { kind: 'not-null', family: 'presence', strength: 1 }, framework, ctx, { actual: left, negated: true })
      : makeAssertion(stmt, { kind: 'not-equal', family: 'equality', strength: 2 }, framework, ctx, {
          actual: left,
          expected: right,
          negated: true,
        });
  }
  if (op === 'in' || op === 'not in') {
    return makeAssertion(stmt, { kind: 'contains', family: 'collection', strength: 2 }, framework, ctx, {
      actual: right,
      expected: left,
      negated: op === 'not in',
    });
  }
  if (['<', '>', '<=', '>='].includes(op)) {
    return makeAssertion(stmt, { kind: 'compare', family: 'compare', strength: 2 }, framework, ctx, { actual: left, expected: right });
  }
  return null;
}

function classifyAssertStatement(stmt: Node, ctx: Ctx): Assertion | null {
  const exprRaw = named(stmt)[0];
  if (!exprRaw) return null;
  const expr = unwrap(exprRaw);
  if (expr.type === 'comparison_operator') {
    return (
      classifyComparison(stmt, expr, ctx, 'pytest') ??
      makeAssertion(stmt, { kind: 'truthy', family: 'presence', strength: 1 }, 'pytest', ctx, { actual: expr })
    );
  }
  if (isTruthyConstant(expr)) return makeAssertion(stmt, TAUTOLOGY, 'pytest', ctx, { actual: expr });
  if (isFalsyConstant(expr)) return makeAssertion(stmt, { kind: 'fail', family: 'other', strength: 2 }, 'pytest', ctx, {});
  if (expr.type === 'call') {
    const fnText = field(expr, 'function')?.text ?? '';
    const args = positional(expr);
    if (fnText === 'isinstance') {
      return makeAssertion(stmt, { kind: 'type', family: 'type', strength: 2 }, 'pytest', ctx, {
        actual: args[0] ?? null,
        expected: args[1] ?? null,
      });
    }
    if (fnText === 'math.isclose' || fnText === 'isclose' || fnText === 'np.isclose' || fnText === 'numpy.isclose') {
      const a = makeAssertion(stmt, { kind: 'equal', family: 'equality', strength: 3 }, 'pytest', ctx, {
        actual: args[0] ?? null,
        expected: args[1] ?? null,
      });
      const relName = fnText.startsWith('math') || fnText === 'isclose' ? 'rel_tol' : 'rtol';
      const absName = fnText.startsWith('math') || fnText === 'isclose' ? 'abs_tol' : 'atol';
      const rel = numberArg(kwarg(expr, relName));
      const abs = numberArg(kwarg(expr, absName));
      const r = rangeOf(expr);
      ctx.tolerances.set(a, [
        rel !== undefined
          ? { kind: 'rel', value: rel, assertionIndex: 0, range: r }
          : { kind: 'rel', value: 1e-9, assertionIndex: 0, range: r, isDefault: true },
        abs !== undefined
          ? { kind: 'abs', value: abs, assertionIndex: 0, range: r }
          : { kind: 'abs', value: 0, assertionIndex: 0, range: r, isDefault: true },
      ]);
      return a;
    }
  }
  if (expr.type === 'not_operator') {
    const inner = field(expr, 'argument');
    if (inner && isFalsyConstant(unwrap(inner))) return makeAssertion(stmt, TAUTOLOGY, 'pytest', ctx, { actual: inner });
    return makeAssertion(stmt, { kind: 'falsy', family: 'presence', strength: 1 }, 'pytest', ctx, { actual: inner, negated: true });
  }
  return makeAssertion(stmt, { kind: 'truthy', family: 'presence', strength: 1 }, 'pytest', ctx, { actual: expr });
}

function errorTypeOf(n: Node | undefined): string {
  if (!n) return '';
  const u = unwrap(n);
  if (u.type === 'tuple')
    return named(u)
      .map((x) => x.text)
      .join('|');
  return u.text;
}

function isBroadError(t: string): boolean {
  return t === '' || t.split('|').some((x) => BROAD_EXCEPTIONS.has(x.trim()));
}

function stringValue(n: Node | null | undefined): string | undefined {
  if (!n) return undefined;
  return normalize(n.text, 'python');
}

/** `pytest.skip()`, `self.skipTest()` or `pytest.xfail()` in a test body. */
function bodyMarkerOf(call: Node, ctx: Ctx): Marker | null {
  const fn = field(call, 'function');
  const fnText = fn?.text.replace(/\s+/g, '') ?? '';
  const obj = fn?.type === 'attribute' ? field(fn, 'object') : null;
  if (fnText === 'pytest.skip' || (obj?.text === 'self' && lastSegment(fn) === 'skipTest')) return bodyMarker(call, 'skip', ctx);
  if (fnText === 'pytest.xfail') return bodyMarker(call, 'xfail', ctx);
  return null;
}

/** The assertion a call makes, if any. `withBodyActual` is set for `with pytest.raises(...)`. */
function classifyCall(call: Node, ctx: Ctx, withBodyActual?: string): Assertion | null {
  const fn = field(call, 'function');
  if (!fn) return null;
  const fnText = fn.text.replace(/\s+/g, '');
  const seg = lastSegment(fn);
  const obj = fn.type === 'attribute' ? field(fn, 'object') : null;
  const args = positional(call);
  const rangeNode = call.parent?.type === 'expression_statement' ? call.parent : call;

  // pytest.raises / pytest.warns
  if (fnText === 'pytest.raises' || fnText === 'raises') {
    const errorType = errorTypeOf(args[0]);
    const broad = isBroadError(errorType);
    const match = kwarg(call, 'match');
    const actualText = withBodyActual ?? (args[1] ? ctx.norm(args[1]) : 'raises');
    const a = makeAssertion(rangeNode, { kind: 'throws', family: 'error', strength: broad ? 2 : 3 }, 'pytest', ctx, {
      actualText,
      errorType,
      matcher: 'pytest.raises',
      ...(match ? { errorMessage: stringValue(match) ?? '' } : {}),
    });
    if (withBodyActual === undefined && args[1]) a.actualCalls = callNames(args[1]);
    return a;
  }
  if (fnText === 'pytest.warns' || fnText === 'pytest.deprecated_call') {
    return makeAssertion(rangeNode, { kind: 'other', family: 'other', strength: 2 }, 'pytest', ctx, {
      actualText: withBodyActual ?? 'warns',
      matcher: fnText,
    });
  }
  if (fnText === 'pytest.fail')
    return makeAssertion(rangeNode, { kind: 'fail', family: 'other', strength: 2 }, 'pytest', ctx, { matcher: fnText });

  // unittest self.assert*
  if (
    obj &&
    (obj.text === 'self' || obj.text === 'cls') &&
    (seg in UNITTEST || seg === 'fail' || seg === 'assertRaises' || seg === 'assertRaisesRegex' || seg === 'assertRaisesRegexp')
  ) {
    if (seg === 'fail')
      return makeAssertion(rangeNode, { kind: 'fail', family: 'other', strength: 2 }, 'unittest', ctx, { matcher: 'fail' });
    if (seg.startsWith('assertRaises')) {
      const errorType = errorTypeOf(args[0]);
      const broad = isBroadError(errorType);
      const actualText = withBodyActual ?? (args[1] ? ctx.norm(args[1]) : 'raises');
      const a = makeAssertion(rangeNode, { kind: 'throws', family: 'error', strength: broad ? 2 : 3 }, 'unittest', ctx, {
        actualText,
        errorType,
        matcher: seg,
        ...(seg !== 'assertRaises' && args[1] ? { errorMessage: stringValue(args[1]) ?? '' } : {}),
      });
      return a;
    }
    const spec = UNITTEST[seg] as Spec;
    if (seg === 'assertTrue' || seg === 'assertFalse' || seg === 'assert_') {
      const arg = args[0] ? unwrap(args[0]) : undefined;
      if (arg && (seg === 'assertTrue' ? isTruthyConstant(arg) : isFalsyConstant(arg))) {
        return makeAssertion(rangeNode, TAUTOLOGY, 'unittest', ctx, { actual: arg, matcher: seg });
      }
      if (arg?.type === 'comparison_operator' && seg !== 'assertFalse') {
        const c = classifyComparison(rangeNode, arg, ctx, 'unittest');
        if (c) {
          c.matcher = seg;
          return c;
        }
      }
      return makeAssertion(rangeNode, spec, 'unittest', ctx, { actual: args[0] ?? null, matcher: seg, negated: seg === 'assertFalse' });
    }
    let actual = args[0] ?? null;
    let expected = args[1] ?? null;
    if (spec.kind === 'contains') {
      actual = args[1] ?? null;
      expected = args[0] ?? null;
    } else if (actual && expected && isLiteral(unwrap(actual), 'python') && !isLiteral(unwrap(expected), 'python')) {
      [actual, expected] = [expected, actual];
    }
    if (actual && expected && (spec.kind === 'equal' || spec.kind === 'identity') && ctx.norm(actual) === ctx.norm(expected)) {
      return makeAssertion(rangeNode, TAUTOLOGY, 'unittest', ctx, { actual, expected, matcher: seg });
    }
    const a = makeAssertion(rangeNode, spec, 'unittest', ctx, {
      actual,
      ...(spec.kind === 'not-null' || (spec.kind === 'identity' && seg === 'assertIsNone') ? {} : { expected }),
      matcher: seg,
      negated: /Not|IsNot/.test(seg),
    });
    if (seg.startsWith('assertAlmostEqual') || seg === 'assertAlmostEquals') {
      const places = numberArg(kwarg(call, 'places')) ?? numberArg(args[2]);
      const delta = numberArg(kwarg(call, 'delta'));
      const r = rangeOf(call);
      ctx.tolerances.set(
        a,
        delta !== undefined
          ? [{ kind: 'delta', value: delta, assertionIndex: 0, range: r }]
          : places !== undefined
            ? [{ kind: 'places', value: places, assertionIndex: 0, range: r }]
            : [{ kind: 'places', value: 7, assertionIndex: 0, range: r, isDefault: true }],
      );
    }
    return a;
  }

  // mock.assert_*
  if (obj && seg in MOCK_ASSERTS) {
    const spec = MOCK_ASSERTS[seg] as Spec;
    const a = makeAssertion(rangeNode, spec, 'mock', ctx, { actual: obj, matcher: seg });
    if (args[0]) {
      a.expected = args.map((x) => ctx.norm(x)).join(',');
      a.expectedIsLiteral = args.every((x) => isLiteral(unwrap(x), 'python'));
    }
    return a;
  }

  // numpy / pandas testing
  if (
    seg in ARRAY_ASSERTS &&
    (fn.type === 'identifier' || /(?:^|\.)testing\.[\w]+$/.test(fnText) || /^(?:np|numpy|pd|pandas|npt|tm)\./.test(fnText))
  ) {
    const spec = ARRAY_ASSERTS[seg] as Spec & { tol?: 'allclose' | 'decimal' };
    const framework: Assertion['framework'] =
      /^(?:pd|pandas|tm)\./.test(fnText) || seg.includes('frame') || seg.includes('series') || seg.includes('index') ? 'helper' : 'numpy';
    const a = makeAssertion(rangeNode, spec, framework, ctx, { actual: args[0] ?? null, expected: args[1] ?? null, matcher: seg });
    const r = rangeOf(call);
    if (spec.tol === 'allclose') {
      const rtol = numberArg(kwarg(call, 'rtol')) ?? numberArg(args[2]);
      const atol = numberArg(kwarg(call, 'atol')) ?? numberArg(args[3]);
      ctx.tolerances.set(a, [
        rtol !== undefined
          ? { kind: 'rel', value: rtol, assertionIndex: 0, range: r }
          : { kind: 'rel', value: 1e-7, assertionIndex: 0, range: r, isDefault: true },
        atol !== undefined
          ? { kind: 'abs', value: atol, assertionIndex: 0, range: r }
          : { kind: 'abs', value: 0, assertionIndex: 0, range: r, isDefault: true },
      ]);
    } else if (spec.tol === 'decimal') {
      const decimal = numberArg(kwarg(call, 'decimal')) ?? numberArg(args[2]);
      ctx.tolerances.set(a, [
        decimal !== undefined
          ? { kind: 'places', value: decimal, assertionIndex: 0, range: r }
          : { kind: 'places', value: seg === 'assert_array_almost_equal' ? 6 : 7, assertionIndex: 0, range: r, isDefault: true },
      ]);
    }
    return a;
  }
  return null;
}

function bodyMarker(call: Node, kind: Marker['kind'], ctx: Ctx): Marker {
  let conditional = false;
  let platformOnly = false;
  let p = call.parent;
  while (p && p.type !== 'function_definition') {
    if (p.type === 'if_statement' || p.type === 'elif_clause' || p.type === 'else_clause' || p.type === 'conditional_expression') {
      conditional = true;
      const cond = field(p, 'condition');
      if (cond) platformOnly = isPlatformCondition(cond.text);
      break;
    }
    p = p.parent;
  }
  const rangeNode = call.parent?.type === 'expression_statement' ? call.parent : call;
  const m: Marker = { kind, scope: 'test', conditional, range: rangeOf(rangeNode), text: clipText(lineText(ctx.lines, rangeNode)) };
  if (conditional) m.platformOnly = platformOnly;
  return m;
}

function exceptTypeText(clause: Node): string | null {
  const value = field(clause, 'value');
  if (value) {
    if (value.type === 'as_pattern') return named(value)[0]?.text ?? '';
    return value.text;
  }
  // Older grammar shapes: first named child that is not the block.
  const first = named(clause).find((c) => c.type !== 'block');
  return first ? (first.type === 'as_pattern' ? (named(first)[0]?.text ?? '') : first.text) : null;
}

const LOGGING_CALL = /^(?:print|logging\.\w+|log\.\w+|logger\.\w+|LOG\.\w+|LOGGER\.\w+|self\.log\w*\.\w+|warnings\.warn)$/;

function analyzeTry(n: Node, ctx: Ctx): TryBlock {
  const body = field(n, 'body');
  const clauses = named(n).filter((c) => c.type === 'except_clause' || c.type === 'except_group_clause');
  let catchesBroad = false;
  let rethrows = false;
  let emptyHandler = false;
  for (const clause of clauses) {
    const t = exceptTypeText(clause);
    const types = t === null ? [''] : t.replace(/[()\s]/g, '').split(',');
    const broad = t === null || types.some((x) => BROAD_EXCEPTIONS.has(x));
    if (!broad) continue;
    catchesBroad = true;
    const block = named(clause).find((c) => c.type === 'block');
    const stmts = named(block);
    const hasRaise = !!block && block.descendantsOfType(['raise_statement', 'assert_statement']).length > 0;
    const hasFail =
      !!block &&
      block
        .descendantsOfType('call')
        .some((c) => /^(?:pytest\.fail|self\.fail|self\.assert\w+)$/.test(field(c as Node, 'function')?.text ?? ''));
    if (hasRaise || hasFail) rethrows = true;
    const empty = stmts.every((s) => {
      if (s.type === 'pass_statement' || s.type === 'continue_statement') return true;
      if (s.type === 'expression_statement') {
        const e = named(s)[0];
        if (!e) return true;
        if (e.type === 'ellipsis') return true;
        if (e.type === 'call') return LOGGING_CALL.test(field(e, 'function')?.text ?? '');
        if (e.type === 'string') return true;
      }
      return false;
    });
    if (empty) emptyHandler = true;
  }
  const tb: TryBlock = {
    range: rangeOf(n),
    catchesBroad,
    rethrows,
    emptyHandler,
    wrapsAssertions: false,
    key: shortHash(normalize(n.text, 'python')),
  };
  if (body) ctx.tryBodyEnds.set(tb, body.endPosition.row + 1);
  return tb;
}

function collectFunctions(root: Node, ctx: Ctx): void {
  walk(root, (n) => {
    if (n.type !== 'function_definition') return true;
    const name = field(n, 'name')?.text ?? '';
    const qual: string[] = [name];
    let p = n.parent;
    while (p) {
      if (p.type === 'class_definition' || p.type === 'function_definition') qual.unshift(field(p, 'name')?.text ?? '');
      p = p.parent;
    }
    const params = new Set(
      named(field(n, 'parameters'))
        .map((x) => (x.type === 'identifier' ? x.text : (field(x, 'name')?.text ?? named(x)[0]?.text ?? '')))
        .filter((x) => x && x !== 'self' && x !== 'cls'),
    );
    const body = field(n, 'body');
    const returnsLiteral: FunctionInfo['returnsLiteral'] = [];
    const literalComparisons: FunctionInfo['literalComparisons'] = [];
    let hasAssertions = false;
    if (body) {
      walk(body, (x) => {
        if (x.type === 'function_definition' || x.type === 'lambda') return false;
        if (x.type === 'return_statement') {
          const v = named(x)[0];
          if (v && isLiteral(unwrap(v), 'python')) returnsLiteral.push({ value: ctx.norm(v), range: rangeOf(x) });
        }
        if (x.type === 'if_statement' || x.type === 'elif_clause') {
          const cond = field(x, 'condition');
          const cmp = cond ? unwrap(cond) : null;
          if (cmp?.type === 'comparison_operator') {
            const { operands, ops } = comparisonParts(cmp);
            if (operands.length === 2 && (ops[0] === '==' || ops[0] === 'in')) {
              const [l, r] = operands as [Node, Node];
              const param = params.has(l.text) ? l : params.has(r.text) ? r : null;
              const lit = param === l ? r : l;
              if (param && isLiteral(unwrap(lit), 'python')) {
                const cons = field(x, 'consequence');
                const ret = cons ? named(cons).find((s) => s.type === 'return_statement') : undefined;
                const retVal = ret ? named(ret)[0] : undefined;
                const entry: FunctionInfo['literalComparisons'][number] = { param: param.text, value: ctx.norm(lit), range: rangeOf(x) };
                if (retVal && isLiteral(unwrap(retVal), 'python')) entry.returns = ctx.norm(retVal);
                literalComparisons.push(entry);
              }
            }
          }
        }
        if (x.type === 'assert_statement') hasAssertions = true;
        if (x.type === 'call') {
          const t = field(x, 'function')?.text ?? '';
          if (/^(?:self\.assert\w+|pytest\.(?:raises|fail)|\w+\.assert_\w+)$/.test(t) || /(?:^|\.)assert_\w+$/.test(t))
            hasAssertions = true;
        }
        return true;
      });
    }
    ctx.facts.functions.push({
      name,
      qualifiedName: qual.filter(Boolean).join('.'),
      range: rangeOf(n),
      returnsLiteral,
      literalComparisons,
      bodyHash: shortHash(body ? normalize(body.text, 'python') : ''),
      hasAssertions,
    });
    return true;
  });
}

const ENV_NODE_TYPES = new Set(['comparison_operator', 'call', 'attribute', 'subscript', 'boolean_operator', 'not_operator']);

function collectTestEnv(root: Node, ctx: Ctx): void {
  const found: Node[] = [];
  walk(root, (n) => {
    if (!ENV_NODE_TYPES.has(n.type)) return true;
    const norm = ctx.norm(n);
    if (!matchTestEnv(norm, 'python')) return true;
    // Keep the innermost meaningful node: descend to find a smaller match first.
    const inner = named(n).find((c) => ENV_NODE_TYPES.has(c.type) && matchTestEnv(ctx.norm(c), 'python'));
    if (inner && n.type === 'boolean_operator') return true;
    found.push(n);
    return false;
  });
  for (const n of found) {
    const pattern = matchTestEnv(ctx.norm(n), 'python');
    if (!pattern) continue;
    let fnName = '';
    let p = n.parent;
    let guard: Node | null = null;
    while (p) {
      if (!guard && (p.type === 'if_statement' || p.type === 'elif_clause' || p.type === 'conditional_expression')) {
        const cond = field(p, 'condition') ?? (p.type === 'conditional_expression' ? named(p)[1] : null);
        if (cond && isWithin(n, cond)) guard = p;
      }
      if (p.type === 'function_definition') {
        fnName = field(p, 'name')?.text ?? '';
        break;
      }
      p = p.parent;
    }
    let guardsReturn = false;
    let onlyLogging = false;
    if (guard) {
      if (guard.type === 'conditional_expression') {
        guardsReturn = guard.parent?.type === 'return_statement';
      } else {
        const cons = field(guard, 'consequence');
        guardsReturn = !!cons && cons.descendantsOfType('return_statement').length > 0;
        const stmts = named(cons);
        onlyLogging =
          stmts.length > 0 &&
          stmts.every(
            (s) =>
              s.type === 'expression_statement' &&
              named(s)[0]?.type === 'call' &&
              LOGGING_CALL.test(field(named(s)[0] as Node, 'function')?.text ?? ''),
          );
      }
    }
    ctx.facts.testEnvChecks.push({
      pattern: pattern.id,
      range: rangeOf(n),
      text: clipText(lineText(ctx.lines, n)),
      inInSourceTestBlock: false,
      functionName: fnName,
      guardsReturn,
      onlyLogging,
    } satisfies TestEnvCheck);
  }
}

/** Mocks outside tests (fixtures, setUp). */
function collectModuleMocks(root: Node, ctx: Ctx): void {
  const inTests = new Set(ctx.facts.mocks.map((m) => `${m.range.startLine}:${m.text}`));
  walk(root, (n) => {
    if (n.type !== 'call') return true;
    const m = mockFromDecoratorOrCall(n);
    if (m && !inTests.has(`${m.range.startLine}:${m.text}`)) ctx.facts.mocks.push(m);
    return true;
  });
}
