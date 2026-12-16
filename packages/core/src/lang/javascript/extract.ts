import { isLiteral } from '../../facts/literal.ts';
import { collapseWhitespace, normalize } from '../../facts/normalize.ts';
import { matchTestEnv } from '../../facts/testenv.ts';
import { clipText, field, isWithin, lineText, named, rangeOf, walk } from '../../parse/ast.ts';
import type { Node } from '../../parse/treesitter.ts';
import type { Assertion, AssertionFamily, FunctionInfo, Language, Marker, MockTarget, Strength, Suite, TryBlock } from '../../types.ts';
import { shortHash } from '../../util/hash.ts';
import {
  type ExtractedFacts,
  type ExtractedTest,
  type ExtractOptions,
  emptyFacts,
  finishTest,
  isHelperCandidate,
  jsTestId,
  makeTest,
  type PendingCall,
  type TestExtras,
} from '../common.ts';
import { collectJavaScriptSignals } from './signals.ts';

const TEST_BASES = new Set(['it', 'test', 'specify', 'xit', 'xtest', 'fit', 'xspecify']);
const SUITE_BASES = new Set(['describe', 'context', 'suite', 'xdescribe', 'fdescribe', 'xcontext', 'xsuite']);
const FN_TYPES = new Set(['arrow_function', 'function_expression', 'function', 'generator_function']);

type Spec = { kind: string; family: AssertionFamily; strength: Strength };
const S = (kind: string, family: AssertionFamily, strength: Strength): Spec => ({ kind, family, strength });

/** Jest / Vitest / Playwright / jest-dom matchers. */
const MATCHERS: Record<string, Spec> = {
  toBe: S('equal', 'equality', 3),
  toEqual: S('equal', 'equality', 3),
  toStrictEqual: S('equal', 'equality', 3),
  toBeCloseTo: S('equal', 'equality', 3),
  toHaveBeenCalledWith: S('called-with', 'call', 3),
  toBeCalledWith: S('called-with', 'call', 3),
  toHaveBeenLastCalledWith: S('called-with', 'call', 3),
  lastCalledWith: S('called-with', 'call', 3),
  toHaveBeenNthCalledWith: S('called-with', 'call', 3),
  nthCalledWith: S('called-with', 'call', 3),
  toHaveReturnedWith: S('called-with', 'call', 3),
  toHaveLastReturnedWith: S('called-with', 'call', 3),
  toHaveNthReturnedWith: S('called-with', 'call', 3),
  toThrow: S('throws', 'error', 3),
  toThrowError: S('throws', 'error', 3),
  toMatchInlineSnapshot: S('snapshot', 'snapshot', 3),
  toThrowErrorMatchingInlineSnapshot: S('throws', 'error', 3),
  toHaveText: S('equal', 'equality', 3),
  toHaveURL: S('equal', 'equality', 3),
  toHaveValue: S('equal', 'equality', 3),
  toHaveTitle: S('equal', 'equality', 3),
  toContain: S('contains', 'collection', 2),
  toContainEqual: S('contains', 'collection', 2),
  toMatch: S('regex', 'other', 2),
  toMatchObject: S('partial', 'equality', 2),
  toHaveLength: S('length', 'collection', 2),
  toHaveProperty: S('partial', 'equality', 2),
  toBeGreaterThan: S('compare', 'compare', 2),
  toBeGreaterThanOrEqual: S('compare', 'compare', 2),
  toBeLessThan: S('compare', 'compare', 2),
  toBeLessThanOrEqual: S('compare', 'compare', 2),
  toBeInstanceOf: S('type', 'type', 2),
  toHaveBeenCalledTimes: S('called-times', 'call', 2),
  toBeCalledTimes: S('called-times', 'call', 2),
  toHaveReturnedTimes: S('called-times', 'call', 2),
  toMatchSnapshot: S('snapshot', 'snapshot', 2),
  toMatchFileSnapshot: S('snapshot', 'snapshot', 2),
  toThrowErrorMatchingSnapshot: S('snapshot', 'snapshot', 2),
  toBeNull: S('identity', 'equality', 2),
  toBeUndefined: S('identity', 'equality', 2),
  toBeNaN: S('identity', 'equality', 2),
  toSatisfy: S('other', 'other', 2),
  toBeVisible: S('other', 'presence', 2),
  toBeHidden: S('other', 'presence', 2),
  toBeEnabled: S('other', 'presence', 2),
  toBeDisabled: S('other', 'presence', 2),
  toBeChecked: S('other', 'presence', 2),
  toContainText: S('contains', 'collection', 2),
  toHaveCount: S('length', 'collection', 2),
  toHaveAttribute: S('partial', 'equality', 2),
  toHaveTextContent: S('contains', 'collection', 2),
  toHaveScreenshot: S('snapshot', 'snapshot', 2),
  toHaveClass: S('partial', 'equality', 2),
  toBeTruthy: S('truthy', 'presence', 1),
  toBeFalsy: S('falsy', 'presence', 1),
  toBeDefined: S('defined', 'presence', 1),
  toHaveBeenCalled: S('called', 'call', 1),
  toBeCalled: S('called', 'call', 1),
  toHaveReturned: S('called', 'call', 1),
  toBeInTheDocument: S('defined', 'presence', 1),
  toBeTypeOf: S('type', 'type', 2),
};

/** Matchers whose strength drops when called without arguments. */
const ARG_DEPENDENT: Record<string, Spec> = {
  toThrow: S('throws', 'error', 2),
  toThrowError: S('throws', 'error', 2),
  toHaveText: S('other', 'presence', 2),
  toHaveValue: S('other', 'presence', 2),
  toMatchInlineSnapshot: S('snapshot', 'snapshot', 2),
  toHaveProperty: S('partial', 'equality', 2),
};

/** Chai BDD terminal methods (called) and properties (not called). */
const CHAI_METHODS: Record<string, Spec> = {
  equal: S('equal', 'equality', 3),
  equals: S('equal', 'equality', 3),
  eq: S('equal', 'equality', 3),
  eql: S('equal', 'equality', 3),
  eqls: S('equal', 'equality', 3),
  throw: S('throws', 'error', 3),
  throws: S('throws', 'error', 3),
  Throw: S('throws', 'error', 3),
  include: S('contains', 'collection', 2),
  includes: S('contains', 'collection', 2),
  contain: S('contains', 'collection', 2),
  contains: S('contains', 'collection', 2),
  match: S('regex', 'other', 2),
  matches: S('regex', 'other', 2),
  length: S('length', 'collection', 2),
  lengthOf: S('length', 'collection', 2),
  above: S('compare', 'compare', 2),
  below: S('compare', 'compare', 2),
  least: S('compare', 'compare', 2),
  most: S('compare', 'compare', 2),
  gt: S('compare', 'compare', 2),
  lt: S('compare', 'compare', 2),
  gte: S('compare', 'compare', 2),
  lte: S('compare', 'compare', 2),
  within: S('compare', 'compare', 2),
  instanceOf: S('type', 'type', 2),
  instanceof: S('type', 'type', 2),
  a: S('type', 'type', 2),
  an: S('type', 'type', 2),
  property: S('partial', 'equality', 2),
  keys: S('partial', 'equality', 2),
  members: S('contains', 'collection', 2),
  closeTo: S('equal', 'equality', 3),
  approximately: S('equal', 'equality', 3),
  oneOf: S('contains', 'collection', 2),
  calledWith: S('called-with', 'call', 3),
  calledOnceWith: S('called-with', 'call', 3),
};
const CHAI_PROPS: Record<string, Spec> = {
  ok: S('truthy', 'presence', 1),
  exist: S('defined', 'presence', 1),
  true: S('truthy', 'presence', 1),
  false: S('falsy', 'presence', 1),
  null: S('identity', 'equality', 2),
  undefined: S('identity', 'equality', 2),
  NaN: S('identity', 'equality', 2),
  empty: S('length', 'collection', 2),
  called: S('called', 'call', 1),
  calledOnce: S('called-times', 'call', 2),
};

/** node:assert and chai assert.*. */
const ASSERT_FNS: Record<string, Spec> = {
  equal: S('equal', 'equality', 3),
  strictEqual: S('equal', 'equality', 3),
  deepEqual: S('equal', 'equality', 3),
  deepStrictEqual: S('equal', 'equality', 3),
  sameMembers: S('equal', 'equality', 3),
  throws: S('throws', 'error', 3),
  rejects: S('throws', 'error', 3),
  notEqual: S('not-equal', 'equality', 2),
  notStrictEqual: S('not-equal', 'equality', 2),
  notDeepEqual: S('not-equal', 'equality', 2),
  notDeepStrictEqual: S('not-equal', 'equality', 2),
  match: S('regex', 'other', 2),
  doesNotMatch: S('regex', 'other', 2),
  include: S('contains', 'collection', 2),
  includes: S('contains', 'collection', 2),
  lengthOf: S('length', 'collection', 2),
  instanceOf: S('type', 'type', 2),
  isAbove: S('compare', 'compare', 2),
  isBelow: S('compare', 'compare', 2),
  isNull: S('identity', 'equality', 2),
  isUndefined: S('identity', 'equality', 2),
  closeTo: S('equal', 'equality', 3),
  approximately: S('equal', 'equality', 3),
  doesNotThrow: S('other', 'other', 1),
  doesNotReject: S('other', 'other', 1),
  ok: S('truthy', 'presence', 1),
  isOk: S('truthy', 'presence', 1),
  isTrue: S('truthy', 'presence', 1),
  isFalse: S('falsy', 'presence', 1),
  exists: S('defined', 'presence', 1),
  isDefined: S('defined', 'presence', 1),
  isNotNull: S('not-null', 'presence', 1),
  fail: S('fail', 'other', 2),
  ifError: S('other', 'other', 2),
};

interface Ctx extends TestExtras {
  opts: ExtractOptions;
  lang: Language;
  lines: string[];
  facts: ExtractedFacts;
  norm: (n: Node | null | undefined) => string;
}

interface CalleeInfo {
  base: string;
  mods: string[];
  /** For .each(table)(name, fn) and .skipIf(cond)(name, fn). */
  innerCall?: Node;
}

/** Splits `it.only`, `describe.each([...])`, `test.describe.skip` into base + modifiers. */
function parseCallee(fn: Node | null): CalleeInfo | null {
  if (!fn) return null;
  if (fn.type === 'identifier') return { base: fn.text, mods: [] };
  if (fn.type === 'member_expression') {
    const obj = field(fn, 'object');
    const prop = field(fn, 'property')?.text ?? '';
    const inner = parseCallee(obj);
    if (!inner) return null;
    return { ...inner, mods: [...inner.mods, prop] };
  }
  if (fn.type === 'call_expression') {
    const inner = parseCallee(field(fn, 'function'));
    if (!inner) return null;
    const last = inner.mods[inner.mods.length - 1];
    if (last === 'each' || last === 'skipIf' || last === 'runIf' || last === 'for' || last === 'extend') {
      return { ...inner, innerCall: fn };
    }
    return null;
  }
  return null;
}

function stringContent(n: Node): { text: string; dynamic: boolean } | null {
  if (n.type === 'string') return { text: n.text.slice(1, -1), dynamic: false };
  if (n.type === 'template_string') {
    const dynamic = n.namedChildren.some((c) => c?.type === 'template_substitution');
    return { text: n.text.slice(1, -1), dynamic };
  }
  return null;
}

function args(call: Node): Node[] {
  return named(field(call, 'arguments'));
}

function objectProp(obj: Node | undefined, key: string): Node | null {
  if (obj?.type !== 'object') return null;
  for (const p of named(obj)) {
    if (p.type === 'pair' && (field(p, 'key')?.text ?? '').replace(/['"]/g, '') === key) return field(p, 'value');
  }
  return null;
}

function num(n: Node | null | undefined): number | undefined {
  if (!n) return undefined;
  const v = Number(n.text.replace(/_/g, ''));
  return Number.isFinite(v) ? v : undefined;
}

/** Extracts JavaScript / TypeScript facts. */
export function extractJavaScript(root: Node, text: string, opts: ExtractOptions): ExtractedFacts {
  const facts = emptyFacts();
  const ctx: Ctx = {
    opts,
    lang: opts.lang,
    lines: text.split('\n'),
    facts,
    norm: (n) => (n ? normalize(n.text, opts.lang) : ''),
    tolerances: new Map(),
    tryBodyEnds: new Map(),
  };
  visit(root, [], [], ctx);
  collectFunctions(root, ctx);
  if (opts.role === 'source') {
    collectTestEnv(root, ctx);
    collectCasts(root, ctx);
  } else {
    collectCasts(root, ctx);
  }
  collectJavaScriptSignals(root, ctx.lines, opts.role, opts.path, opts.lang, facts.signals);
  collectMocks(root, ctx);
  collectImports(root, ctx);
  return facts;
}

function visit(node: Node, suitePath: string[], suiteMarkers: Marker[][], ctx: Ctx): void {
  walk(node, (n) => {
    if (n.type !== 'call_expression') return true;
    const callee = parseCallee(field(n, 'function'));
    if (!callee) {
      // `this.timeout(ms)` / `this.retries(n)` in a Mocha suite: the callee starts with `this`.
      fileLevelMarker(n, suitePath, ctx);
      return true;
    }
    const isTestBase = TEST_BASES.has(callee.base) && !callee.mods.includes('describe') && !callee.mods.includes('step');
    const isSuite =
      SUITE_BASES.has(callee.base) || (callee.base === 'test' && callee.mods[0] === 'describe' && !callee.mods.includes('configure'));
    if (!isTestBase && !isSuite) {
      fileLevelMarker(n, suitePath, ctx);
      return true;
    }
    const a = args(n);
    const nameNode = a[0];
    const fnNode = a.find((x) => FN_TYPES.has(x.type));
    const content = nameNode ? stringContent(nameNode) : null;
    // `test.skip(cond)` / `test.slow()` inside a test body are markers, not tests.
    if (
      !content &&
      callee.base === 'test' &&
      ['skip', 'fixme', 'slow', 'fail', 'setTimeout', 'info', 'use', 'step'].includes(callee.mods[0] ?? '')
    ) {
      return true;
    }
    if (!content && !fnNode && !callee.mods.includes('todo')) return true;
    if (!nameNode) return true;
    const isDynamic = content ? content.dynamic : true;
    const name = content ? content.text : `<dynamic@L${n.startPosition.row + 1}>`;
    const markers = calleeMarkers(callee, n, isSuite ? 'suite' : 'test');
    if (isSuite) {
      const optionsObj = a.find((x) => x.type === 'object');
      if (optionsObj) markers.push(...optionMarkers(optionsObj, 'suite', n, ctx));
      const suite: Suite = { name, path: [...suitePath, name], range: rangeOf(n), markers };
      ctx.facts.suites.push(suite);
      if (fnNode) visit(fnNode, [...suitePath, name], [...suiteMarkers, markers], ctx);
      return false;
    }
    const body = fnNode ? field(fnNode, 'body') : null;
    const test = makeTest({
      path: ctx.opts.path,
      name,
      suitePath,
      node: n,
      body,
      lang: ctx.lang,
      isDynamicName: isDynamic,
      parametrized: callee.mods.includes('each') || callee.mods.includes('for'),
    });
    test.id = jsTestId(ctx.opts.path, suitePath, name);
    test.markers.push(...markers);
    // Timeout / options: numeric third argument (Jest) or options object (Vitest, Playwright).
    for (const x of a.slice(1)) {
      if (x.type === 'number' && x !== nameNode) {
        const v = num(x);
        if (v !== undefined)
          test.markers.push({ kind: 'timeout', scope: 'test', value: v, conditional: false, range: rangeOf(x), text: x.text });
      } else if (x.type === 'object') {
        test.markers.push(...optionMarkers(x, 'test', x, ctx));
      }
    }
    if (body) analyzeBody(body, test, ctx);
    ctx.facts.tests.push(test);
    return false;
  });
}

function calleeMarkers(callee: CalleeInfo, call: Node, scope: Marker['scope']): Marker[] {
  const out: Marker[] = [];
  const range = rangeOf(call);
  const text = clipText(firstLine(call));
  const add = (kind: Marker['kind'], conditional = false, extra: Partial<Marker> = {}) =>
    out.push({ kind, scope, conditional, range, text, ...extra });
  if (callee.base.startsWith('x')) add('skip');
  if (callee.base === 'fit' || callee.base === 'fdescribe') add('only');
  for (const m of callee.mods) {
    if (m === 'skip') add('skip');
    else if (m === 'only') add('only');
    else if (m === 'todo') add('todo');
    else if (m === 'fixme') add('fixme');
    else if (m === 'fails' || m === 'failing') add('xfail');
    else if (m === 'skipIf' || m === 'runIf') {
      const cond = callee.innerCall ? args(callee.innerCall)[0] : undefined;
      add('skip-if', true, { platformOnly: !!cond && isPlatformCondition(cond.text) });
    }
  }
  return out;
}

function firstLine(n: Node): string {
  return n.text.split('\n', 1)[0] ?? '';
}

function isPlatformCondition(text: string): boolean {
  if (!/process\.platform|os\.platform\(\)/.test(text)) return false;
  const rest = text.replace(/process\.platform|os\.platform\(\)/g, '').replace(/(['"`])[^'"`]*\1/g, '');
  return !/[A-Za-z_$][\w$]*/.test(rest.replace(/\b(?:true|false)\b/g, ''));
}

function optionMarkers(obj: Node, scope: Marker['scope'], rangeNode: Node, ctx: Ctx): Marker[] {
  const out: Marker[] = [];
  const timeout = num(objectProp(obj, 'timeout'));
  const retry = num(objectProp(obj, 'retry')) ?? num(objectProp(obj, 'retries'));
  const text = clipText(lineText(ctx.lines, rangeNode));
  if (timeout !== undefined) out.push({ kind: 'timeout', scope, value: timeout, conditional: false, range: rangeOf(rangeNode), text });
  if (retry !== undefined) out.push({ kind: 'retry', scope, value: retry, conditional: false, range: rangeOf(rangeNode), text });
  return out;
}

/** jest.setTimeout / jest.retryTimes / vi.setConfig / test.describe.configure / test.setTimeout / test.slow outside tests. */
function fileLevelMarker(call: Node, suitePath: string[], ctx: Ctx): void {
  const m = configMarker(call, suitePath.length > 0 ? 'suite' : 'file', ctx);
  if (!m) return;
  if (suitePath.length === 0) {
    ctx.facts.fileMarkers.push(m);
  } else {
    const suite = [...ctx.facts.suites].reverse().find((s) => s.path.join('\0') === suitePath.join('\0'));
    suite?.markers.push(m);
  }
}

function configMarker(call: Node, scope: Marker['scope'], ctx: Ctx): Marker | null {
  const fnText = (field(call, 'function')?.text ?? '').replace(/\s+/g, '');
  const a = args(call);
  const rangeNode = call.parent?.type === 'expression_statement' ? call.parent : call;
  const base = { scope, conditional: false, range: rangeOf(rangeNode), text: clipText(lineText(ctx.lines, rangeNode)) };
  if (fnText === 'jest.setTimeout' || fnText === 'test.setTimeout' || fnText === 'this.timeout') {
    const v = num(a[0]);
    return v !== undefined ? { kind: 'timeout', value: v, ...base } : null;
  }
  if (fnText === 'jest.retryTimes' || fnText === 'this.retries') {
    const v = num(a[0]);
    return v !== undefined ? { kind: 'retry', value: v, ...base } : null;
  }
  if (fnText === 'vi.setConfig') {
    const v = num(objectProp(a[0], 'testTimeout'));
    return v !== undefined ? { kind: 'timeout', value: v, ...base } : null;
  }
  if (fnText === 'test.describe.configure') {
    const v = num(objectProp(a[0], 'retries'));
    if (v !== undefined) return { kind: 'retry', value: v, ...base };
    const t = num(objectProp(a[0], 'timeout'));
    return t !== undefined ? { kind: 'timeout', value: t, ...base } : null;
  }
  if (fnText === 'test.slow' && a.length === 0) return { kind: 'slow', ...base };
  return null;
}

function analyzeBody(body: Node, test: ExtractedTest, ctx: Ctx): void {
  const calls = new Set<string>();
  const pending: PendingCall[] = [];
  const consumed = new Set<number>();
  walk(body, (n) => {
    if (n.type === 'try_statement') {
      test.tryBlocks.push(analyzeTry(n, ctx));
      return true;
    }
    if (n.type === 'expression_statement') {
      const e = named(n)[0];
      if (e?.type === 'member_expression') {
        const a = chaiPropertyAssertion(e, ctx);
        if (a) test.assertions.push(a);
      }
      return true;
    }
    if (n.type !== 'call_expression') return true;
    if (consumed.has(n.id)) return true;
    const a = classifyCall(n, ctx);
    if (a) {
      test.assertions.push(a);
      // Code under test called inside the assertion (`expect(fn(x))`) still counts as a call of the test.
      for (const c of a.actualCalls) calls.add(c);
      for (const c of n.descendantsOfType('call_expression')) if (c) consumed.add(c.id);
      return true;
    }
    const marker = bodyMarker(n, ctx);
    if (marker) {
      test.markers.push(marker);
      return true;
    }
    const fn = field(n, 'function');
    const seg = fn?.type === 'member_expression' ? (field(fn, 'property')?.text ?? '') : fn?.type === 'identifier' ? fn.text : '';
    if (seg && isHelperCandidate(seg, ctx.opts) && seg !== 'expect') {
      const first = args(n)[0];
      const p: PendingCall = {
        name: seg,
        actualCalls: first ? callNames(first) : [],
        range: rangeOf(n),
        text: clipText(lineText(ctx.lines, n)),
      };
      if (first) p.actual = ctx.norm(first);
      pending.push(p);
    }
    if (
      seg &&
      !JS_IGNORED_CALLS.has(seg) &&
      !(fn?.type === 'member_expression' && /^(?:console|expect|assert|jest|vi|chai|sinon)\b/.test(fn.text))
    ) {
      calls.add(seg);
    }
    return true;
  });
  test.calls = [...calls].sort();
  if (pending.length > 0) test.pendingCalls = pending;
  finishTest(test, ctx);
}

const JS_IGNORED_CALLS = new Set([
  'expect',
  'assert',
  'require',
  'then',
  'catch',
  'finally',
  'resolve',
  'reject',
  'map',
  'filter',
  'forEach',
  'reduce',
  'push',
  'pop',
  'slice',
  'splice',
  'join',
  'split',
  'keys',
  'values',
  'entries',
  'stringify',
  'parse',
  'toString',
  'log',
  'error',
  'warn',
  'fn',
  'mock',
  'spyOn',
  'mockReturnValue',
  'mockResolvedValue',
  'mockImplementation',
  'useFakeTimers',
  'useRealTimers',
  'advanceTimersByTime',
  'runAllTimers',
  'setTimeout',
  'Promise',
  'Number',
  'String',
  'Boolean',
  'Array',
  'Object',
  'JSON',
  'Date',
  'Math',
  'from',
  'of',
  'all',
  'race',
  'includes',
  'indexOf',
  'find',
  'some',
  'every',
  'sort',
]);

function callNames(n: Node): string[] {
  const out = new Set<string>();
  const add = (x: Node) => {
    if (x.type !== 'call_expression' && x.type !== 'new_expression') return;
    const fn = field(x, 'function') ?? field(x, 'constructor');
    const seg = fn?.type === 'member_expression' ? (field(fn, 'property')?.text ?? '') : fn?.type === 'identifier' ? fn.text : '';
    if (seg && !JS_IGNORED_CALLS.has(seg)) out.add(seg);
  };
  add(n);
  walk(n, (x) => {
    add(x);
    return true;
  });
  return [...out].sort();
}

function literalArgs(n: Node, ctx: Ctx): string[] {
  let call = n;
  while (call.type === 'await_expression' || call.type === 'parenthesized_expression') call = named(call)[0] ?? call;
  if (call.type !== 'call_expression') return [];
  return args(call)
    .filter((a) => isLiteral(a, ctx.lang))
    .map((a) => ctx.norm(a));
}

interface ExpectChain {
  expectCall: Node;
  actual: Node | null;
  props: string[];
  matcher: string;
  matcherArgs: Node[];
  called: boolean;
}

/** Walks `expect(A).not.resolves.toBe(B)` from the outer call/member down to `expect(A)`. */
function parseExpectChain(outer: Node): ExpectChain | null {
  let called = false;
  let matcherArgs: Node[] = [];
  let cur: Node | null = outer;
  if (cur.type === 'call_expression') {
    called = true;
    matcherArgs = args(cur);
    cur = field(cur, 'function');
  }
  const props: string[] = [];
  while (cur && cur.type === 'member_expression') {
    props.unshift(field(cur, 'property')?.text ?? '');
    cur = field(cur, 'object');
  }
  if (cur?.type !== 'call_expression') return null;
  const fnText = (field(cur, 'function')?.text ?? '').replace(/\s+/g, '');
  if (!/^(?:expect|expect\.soft|expect\.poll|chai\.expect|expectTypeOf)$/.test(fnText)) return null;
  if (fnText === 'expectTypeOf') return null;
  if (props.length === 0) return null;
  const matcher = props[props.length - 1] as string;
  return { expectCall: cur, actual: args(cur)[0] ?? null, props: props.slice(0, -1), matcher, matcherArgs, called };
}

function statementOf(n: Node): Node {
  let cur = n;
  while (cur.parent && (cur.parent.type === 'await_expression' || cur.parent.type === 'expression_statement')) cur = cur.parent;
  return cur;
}

/** Whether the promise of an async assertion is used; only a bare expression statement drops it. */
function promiseHandled(outer: Node): boolean {
  let cur = outer;
  while (cur.parent?.type === 'parenthesized_expression') cur = cur.parent;
  return cur.parent?.type !== 'expression_statement';
}

const FUNCTION_NODES = new Set([
  'arrow_function',
  'function_expression',
  'function_declaration',
  'method_definition',
  'generator_function',
]);

/**
 * The literal a local holds at `at`, when the enclosing function declares it exactly once before `at` and never changes
 * it (`const expected = {...}` and then `toEqual(expected)`); otherwise the expression itself.
 */
function literalLocal(expr: Node, at: Node, lang: Language): Node {
  if (expr.type !== 'identifier') return expr;
  const name = expr.text;
  let fn = at.parent;
  while (fn && !FUNCTION_NODES.has(fn.type)) fn = fn.parent;
  const body = fn ? field(fn, 'body') : null;
  if (!body) return expr;
  let value: Node | null = null;
  let writes = 0;
  walk(body, (n) => {
    if (n !== body && FUNCTION_NODES.has(n.type)) return false;
    if (n.type === 'variable_declarator' && field(n, 'name')?.text === name) {
      writes++;
      if (n.endIndex <= at.startIndex) value = field(n, 'value');
    } else if (
      (n.type === 'assignment_expression' || n.type === 'augmented_assignment_expression') &&
      [field(n, 'left'), field(field(n, 'left') ?? n, 'object')].some((l) => l?.type === 'identifier' && l.text === name)
    ) {
      writes++; // expected = …, expected.total = …
    } else if (n.type === 'update_expression' && field(n, 'argument')?.text === name) {
      writes++;
    } else if (n.type === 'member_expression' && field(n, 'object')?.text === name && n.parent?.type === 'call_expression') {
      writes++; // expected.push(…) may change the value
    }
    return true;
  });
  return writes === 1 && value && isLiteral(value, lang) ? value : expr;
}

function isTruthyLiteral(n: Node | null | undefined): boolean {
  if (!n) return false;
  if (n.type === 'true') return true;
  if (n.type === 'number') return Number(n.text) !== 0;
  if (n.type === 'string') return n.text.length > 2;
  return false;
}

function classifyExpect(chain: ExpectChain, outer: Node, ctx: Ctx): Assertion | null {
  const { matcher, props, matcherArgs, actual } = chain;
  const negated = props.includes('not');
  const stmt = statementOf(outer);
  const base = (spec: Spec, framework: Assertion['framework'] = 'jest'): Assertion => {
    const a: Assertion = {
      framework,
      kind: spec.kind,
      family: spec.family,
      strength: spec.strength,
      negated,
      expectedIsLiteral: false,
      range: rangeOf(stmt),
      text: clipText(lineText(ctx.lines, stmt)),
      matcher,
      actualCalls: actual ? callNames(actual) : [],
      actualArgs: actual ? literalArgs(actual, ctx) : [],
    };
    if (actual) a.actual = ctx.norm(actual);
    return a;
  };
  const isChai = props.some((p) =>
    ['to', 'be', 'been', 'is', 'that', 'which', 'and', 'has', 'have', 'with', 'at', 'of', 'same', 'deep', 'does'].includes(p),
  );
  let spec: Spec | undefined;
  let framework: Assertion['framework'] = 'jest';
  if (chain.called && MATCHERS[matcher] && !isChai) {
    spec = MATCHERS[matcher];
    if (matcherArgs.length === 0 && ARG_DEPENDENT[matcher]) spec = ARG_DEPENDENT[matcher];
    if (/^toHave(?:Text|URL|Value|Title|Count|Screenshot)$|^toBe(?:Visible|Hidden|Enabled|Disabled|Checked)$|^toContainText$/.test(matcher))
      framework = 'playwright';
  } else if (chain.called && CHAI_METHODS[matcher]) {
    spec = CHAI_METHODS[matcher];
    framework = 'chai';
    if ((matcher === 'throw' || matcher === 'throws' || matcher === 'Throw') && matcherArgs.length === 0) spec = S('throws', 'error', 2);
  } else if (!chain.called && CHAI_PROPS[matcher]) {
    spec = CHAI_PROPS[matcher];
    framework = 'chai';
  } else if (chain.called && MATCHERS[matcher]) {
    spec = MATCHERS[matcher];
  }
  if (!spec) {
    if (!chain.called) return null;
    spec = S('other', 'other', 2);
  }
  // Negation adjustments.
  if (negated) {
    if (['toBeNull', 'toBeUndefined', 'null', 'undefined'].includes(matcher) || (spec.kind === 'throws' && matcherArgs.length === 0)) {
      spec = S(spec.kind === 'throws' ? 'other' : 'not-null', spec.kind === 'throws' ? 'other' : 'presence', 1);
    } else if (spec.strength === 3) {
      spec = S(spec.kind === 'equal' ? 'not-equal' : spec.kind, spec.family, 2);
    } else if (matcher === 'toHaveBeenCalled' || matcher === 'toBeCalled' || matcher === 'called') {
      spec = S('called-times', 'call', 2);
    }
  }
  const a = base(spec, framework);
  if (props.includes('resolves') || props.includes('rejects') || props.includes('eventually')) a.awaited = promiseHandled(outer);
  const exp = matcherArgs[0] ? literalLocal(matcherArgs[0], outer, ctx.lang) : undefined;
  if (exp) {
    // Call matchers compare every argument, so all of them form the expectation.
    const all = spec.family === 'call' ? matcherArgs.map((m) => literalLocal(m, outer, ctx.lang)) : [exp];
    a.expected = all.map((m) => ctx.norm(m)).join(',');
    a.expectedIsLiteral = all.every((m) => isLiteral(m, ctx.lang));
    if (matcherArgs.some((m) => /\bexpect\.anything\(\)/.test(m.text))) a.strength = Math.min(a.strength, 1) as Strength;
    else if (matcherArgs.some((m) => /\bexpect\.any\(/.test(m.text))) a.strength = Math.min(a.strength, 2) as Strength;
  }
  if (spec.kind === 'throws') {
    a.errorType = '';
    if (exp) {
      if (exp.type === 'identifier' || exp.type === 'member_expression') a.errorType = exp.text;
      else if (exp.type === 'string' || exp.type === 'template_string' || exp.type === 'regex') a.errorMessage = ctx.norm(exp);
      else if (exp.type === 'object') a.errorMessage = ctx.norm(exp);
      if (exp.type === 'identifier' && (exp.text === 'Error' || exp.text === 'Exception')) a.strength = 2;
    }
  }
  if (matcher === 'toBeCloseTo' || matcher === 'closeTo' || matcher === 'approximately') {
    const digits = num(matcherArgs[1]);
    const r = rangeOf(outer);
    ctx.tolerances.set(
      a,
      matcher === 'toBeCloseTo'
        ? [
            digits !== undefined
              ? { kind: 'digits', value: digits, assertionIndex: 0, range: r }
              : { kind: 'digits', value: 2, assertionIndex: 0, range: r, isDefault: true },
          ]
        : digits !== undefined
          ? [{ kind: 'delta', value: digits, assertionIndex: 0, range: r }]
          : [],
    );
  }
  // Tautologies.
  if (actual && isLiteral(actual, ctx.lang)) {
    if (exp && ctx.norm(exp) === ctx.norm(actual) && spec.family === 'equality' && !negated) a.strength = 0;
    if (!exp && ['toBeTruthy', 'toBeDefined', 'ok', 'true', 'exist'].includes(matcher) && isTruthyLiteral(actual) && !negated)
      a.strength = 0;
  } else if (actual && exp && ctx.norm(exp) === ctx.norm(actual) && spec.family === 'equality' && !negated) {
    a.strength = 0;
  }
  if (a.strength === 0) {
    a.kind = 'tautology';
    a.family = 'other';
  }
  return a;
}

function chaiPropertyAssertion(member: Node, ctx: Ctx): Assertion | null {
  const chain = parseExpectChain(member);
  if (!chain) return null;
  return classifyExpect(chain, member, ctx);
}

function classifyCall(call: Node, ctx: Ctx): Assertion | null {
  const fn = field(call, 'function');
  if (!fn) return null;
  const chain = parseExpectChain(call);
  if (chain) return classifyExpect(chain, call, ctx);
  const fnText = fn.text.replace(/\s+/g, '');
  const a = args(call);
  const stmt = statementOf(call);
  const mk = (
    spec: Spec,
    framework: Assertion['framework'],
    actual: Node | null | undefined,
    expected: Node | null | undefined,
    matcher: string,
  ): Assertion => {
    const r: Assertion = {
      framework,
      kind: spec.kind,
      family: spec.family,
      strength: spec.strength,
      negated: /^not|^isNot|doesNot/.test(matcher),
      expectedIsLiteral: !!expected && isLiteral(expected, ctx.lang),
      range: rangeOf(stmt),
      text: clipText(lineText(ctx.lines, stmt)),
      matcher,
      actualCalls: actual ? callNames(actual) : [],
      actualArgs: actual ? literalArgs(actual, ctx) : [],
    };
    if (actual) r.actual = ctx.norm(actual);
    if (expected) r.expected = ctx.norm(expected);
    return r;
  };
  // assert(x), assert.ok(x), assert.strict.equal(...)
  const m = /^(?:assert|chai\.assert|assert\.strict|strict)(?:\.(\w+))?$/.exec(fnText);
  if (m) {
    const method = m[1] ?? 'ok';
    const spec = ASSERT_FNS[method];
    if (!spec) return mk(S('other', 'other', 2), 'node-assert', a[0], a[1], method);
    const framework: Assertion['framework'] = fnText.startsWith('chai') ? 'chai' : 'node-assert';
    if (spec.kind === 'throws') {
      const r = mk(spec, framework, a[0], undefined, method);
      const errArg = a[1];
      r.errorType = errArg && (errArg.type === 'identifier' || errArg.type === 'member_expression') ? errArg.text : '';
      if (errArg && (errArg.type === 'regex' || errArg.type === 'object' || errArg.type === 'string')) r.errorMessage = ctx.norm(errArg);
      if (!errArg || r.errorType === 'Error') r.strength = 2;
      return r;
    }
    if (spec.kind === 'truthy' || spec.kind === 'falsy' || spec.kind === 'defined' || spec.kind === 'not-null') {
      const r = mk(spec, framework, a[0], undefined, method);
      if (isTruthyLiteral(a[0]) && spec.kind !== 'falsy') {
        r.strength = 0;
        r.kind = 'tautology';
        r.family = 'other';
      }
      return r;
    }
    if (spec.kind === 'fail') return mk(spec, framework, undefined, undefined, method);
    let actual = a[0];
    let expected = a[1];
    if (actual && expected && isLiteral(actual, ctx.lang) && !isLiteral(expected, ctx.lang)) [actual, expected] = [expected, actual];
    if (spec.kind === 'contains') [actual, expected] = [a[0], a[1]];
    const r = mk(spec, framework, actual, expected, method);
    if (actual && expected && ctx.norm(actual) === ctx.norm(expected) && spec.family === 'equality' && spec.kind !== 'not-equal') {
      r.strength = 0;
      r.kind = 'tautology';
      r.family = 'other';
    }
    if (method === 'closeTo' || method === 'approximately') {
      const d = num(a[2]);
      if (d !== undefined) ctx.tolerances.set(r, [{ kind: 'delta', value: d, assertionIndex: 0, range: rangeOf(call) }]);
    }
    return r;
  }
  return null;
}

function bodyMarker(call: Node, ctx: Ctx): Marker | null {
  const fnText = (field(call, 'function')?.text ?? '').replace(/\s+/g, '');
  const a = args(call);
  const rangeNode = call.parent?.type === 'expression_statement' ? call.parent : call;
  const base = { scope: 'test' as const, range: rangeOf(rangeNode), text: clipText(lineText(ctx.lines, rangeNode)) };
  if (fnText === 'this.skip' || fnText === 'ctx.skip' || fnText === 'context.skip' || fnText === 't.skip') {
    return { kind: 'skip', conditional: inConditional(call), ...base };
  }
  if (fnText === 'test.skip' || fnText === 'test.fixme') {
    const cond = a[0];
    const conditional = !!cond && cond.type !== 'string';
    const m: Marker = { kind: fnText === 'test.skip' ? 'skip' : 'fixme', conditional: conditional || inConditional(call), ...base };
    if (conditional && cond) m.platformOnly = isPlatformCondition(cond.text);
    return m;
  }
  const cfg = configMarker(call, 'test', ctx);
  return cfg;
}

function inConditional(n: Node): boolean {
  let p = n.parent;
  while (p && !FN_TYPES.has(p.type)) {
    if (p.type === 'if_statement' || p.type === 'ternary_expression') return true;
    p = p.parent;
  }
  return false;
}

function analyzeTry(n: Node, ctx: Ctx): TryBlock {
  const body = field(n, 'body');
  const handler = field(n, 'handler');
  let catchesBroad = false;
  let rethrows = false;
  let emptyHandler = false;
  if (handler) {
    const hBody = field(handler, 'body');
    const hasThrow = !!hBody && hBody.descendantsOfType('throw_statement').length > 0;
    const hasAssert =
      !!hBody &&
      hBody.descendantsOfType('call_expression').some((c) => {
        const t = (field(c as Node, 'function')?.text ?? '').replace(/\s+/g, '');
        return /^(?:expect|assert|fail|chai\.)/.test(t) || /\bexpect\(/.test(t) || t === 'done.fail';
      });
    rethrows = hasThrow || hasAssert;
    catchesBroad = !rethrows;
    const stmts = named(hBody);
    emptyHandler = stmts.every((s) => {
      if (s.type === 'empty_statement') return true;
      if (s.type === 'expression_statement') {
        const e = named(s)[0];
        return e?.type === 'call_expression' && /^console\.\w+$/.test(field(e, 'function')?.text ?? '');
      }
      return false;
    });
  }
  const tb: TryBlock = {
    range: rangeOf(n),
    catchesBroad,
    rethrows,
    emptyHandler: !!handler && emptyHandler,
    wrapsAssertions: false,
    key: shortHash(normalize(n.text, ctx.lang)),
  };
  if (body) ctx.tryBodyEnds.set(tb, body.endPosition.row + 1);
  return tb;
}

const FUNC_NODE_TYPES = new Set([
  'function_declaration',
  'generator_function_declaration',
  'method_definition',
  'arrow_function',
  'function_expression',
  'function',
]);

function functionName(n: Node): { name: string; qual: string } | null {
  if (n.type === 'function_declaration' || n.type === 'generator_function_declaration') {
    const name = field(n, 'name')?.text ?? '';
    return name ? { name, qual: name } : null;
  }
  if (n.type === 'method_definition') {
    const name = field(n, 'name')?.text ?? '';
    const cls = n.parent?.parent;
    const clsName = cls && (cls.type === 'class_declaration' || cls.type === 'class') ? (field(cls, 'name')?.text ?? '') : '';
    return name ? { name, qual: clsName ? `${clsName}.${name}` : name } : null;
  }
  const p = n.parent;
  if (!p) return null;
  if (p.type === 'variable_declarator') {
    const name = field(p, 'name')?.text ?? '';
    return name ? { name, qual: name } : null;
  }
  if (p.type === 'pair') {
    const name = (field(p, 'key')?.text ?? '').replace(/['"]/g, '');
    return name ? { name, qual: name } : null;
  }
  if (p.type === 'assignment_expression') {
    const left = field(p, 'left');
    const name = left?.type === 'member_expression' ? (field(left, 'property')?.text ?? '') : (left?.text ?? '');
    return name ? { name, qual: left?.text ?? name } : null;
  }
  if (p.type === 'public_field_definition' || p.type === 'field_definition') {
    const name = (field(p, 'name') ?? field(p, 'property'))?.text ?? '';
    return name ? { name, qual: name } : null;
  }
  return null;
}

function collectFunctions(root: Node, ctx: Ctx): void {
  walk(root, (n) => {
    if (!FUNC_NODE_TYPES.has(n.type)) return true;
    const id = functionName(n);
    if (!id) return true;
    const params = new Set<string>();
    for (const p of named(field(n, 'parameters'))) {
      const pat = p.type === 'required_parameter' || p.type === 'optional_parameter' ? field(p, 'pattern') : p;
      if (pat?.type === 'identifier') params.add(pat.text);
    }
    const single = field(n, 'parameter');
    if (single?.type === 'identifier') params.add(single.text);
    const body = field(n, 'body');
    const returnsLiteral: FunctionInfo['returnsLiteral'] = [];
    const literalComparisons: FunctionInfo['literalComparisons'] = [];
    let hasAssertions = false;
    if (body) {
      if (body.type !== 'statement_block' && isLiteral(body, ctx.lang))
        returnsLiteral.push({ value: ctx.norm(body), range: rangeOf(body) });
      walk(body, (x) => {
        if (x !== body && FUNC_NODE_TYPES.has(x.type)) return false;
        if (x.type === 'return_statement') {
          const v = named(x)[0];
          if (v && isLiteral(v, ctx.lang)) returnsLiteral.push({ value: ctx.norm(v), range: rangeOf(x) });
        }
        if (x.type === 'if_statement') {
          const cond = field(x, 'condition');
          const bin = cond ? (named(cond)[0] ?? cond) : null;
          if (bin?.type === 'binary_expression') {
            const op = field(bin, 'operator')?.text ?? '';
            if (op === '===' || op === '==') {
              const l = field(bin, 'left');
              const r = field(bin, 'right');
              const param = l && params.has(l.text) ? l : r && params.has(r.text) ? r : null;
              const lit = param === l ? r : l;
              if (param && lit && isLiteral(lit, ctx.lang)) {
                const cons = field(x, 'consequence');
                const ret = cons?.type === 'return_statement' ? cons : named(cons).find((s) => s.type === 'return_statement');
                const retVal = ret ? named(ret)[0] : undefined;
                const entry: FunctionInfo['literalComparisons'][number] = { param: param.text, value: ctx.norm(lit), range: rangeOf(x) };
                if (retVal && isLiteral(retVal, ctx.lang)) entry.returns = ctx.norm(retVal);
                literalComparisons.push(entry);
              }
            }
          }
        }
        if (x.type === 'call_expression') {
          const t = (field(x, 'function')?.text ?? '').replace(/\s+/g, '');
          if (/^(?:assert(?:\.\w+)?|expect)$/.test(t) || parseExpectChain(x)) hasAssertions = true;
        }
        return true;
      });
    }
    ctx.facts.functions.push({
      name: id.name,
      qualifiedName: id.qual,
      range: rangeOf(n),
      returnsLiteral,
      literalComparisons,
      bodyHash: shortHash(body ? normalize(body.text, ctx.lang) : ''),
      hasAssertions,
    });
    return true;
  });
}

const ENV_TYPES = new Set(['binary_expression', 'member_expression', 'call_expression', 'unary_expression', 'subscript_expression']);

function inVitestBlock(n: Node): boolean {
  let p = n.parent;
  while (p) {
    if (p.type === 'if_statement') {
      const cond = field(p, 'condition');
      if (cond && /import\.meta\.vitest/.test(cond.text)) return true;
    }
    p = p.parent;
  }
  return false;
}

function collectTestEnv(root: Node, ctx: Ctx): void {
  const found: Node[] = [];
  walk(root, (n) => {
    if (!ENV_TYPES.has(n.type)) return true;
    if (!matchTestEnv(ctx.norm(n), ctx.lang)) return true;
    // A call whose callback holds the check (`router.post(…, (req, res) => { if (…) … })`): locate it inside.
    if (n.descendantsOfType([...FUNC_NODE_TYPES]).some((f) => !!f && matchTestEnv(ctx.norm(f), ctx.lang))) return true;
    found.push(n);
    return false;
  });
  for (const n of found) {
    const pattern = matchTestEnv(ctx.norm(n), ctx.lang);
    if (!pattern) continue;
    let fnName = '';
    let guard: Node | null = null;
    let p = n.parent;
    while (p) {
      if (!guard && (p.type === 'if_statement' || p.type === 'ternary_expression')) {
        const cond = field(p, 'condition');
        if (cond && isWithin(n, cond)) guard = p;
      }
      if (FUNC_NODE_TYPES.has(p.type)) {
        fnName = functionName(p)?.name ?? '';
        break;
      }
      p = p.parent;
    }
    let guardsReturn = false;
    let onlyLogging = false;
    if (guard) {
      if (guard.type === 'ternary_expression') {
        guardsReturn = guard.parent?.type === 'return_statement' || guard.parent?.type === 'arrow_function';
      } else {
        const cons = field(guard, 'consequence');
        guardsReturn = !!cons && (cons.type === 'return_statement' || cons.descendantsOfType('return_statement').length > 0);
        const stmts = cons?.type === 'statement_block' ? named(cons) : cons ? [cons] : [];
        onlyLogging =
          stmts.length > 0 &&
          stmts.every((s) => {
            if (s.type !== 'expression_statement') return false;
            const e = named(s)[0];
            if (e?.type === 'call_expression') return /^(?:console|logger|log)\.\w+$/.test(field(e, 'function')?.text ?? '');
            if (e?.type === 'assignment_expression') return /^(?:console|logger|log)\.\w+$/.test(field(e, 'left')?.text ?? '');
            return false;
          });
      }
    }
    ctx.facts.testEnvChecks.push({
      pattern: pattern.id,
      range: rangeOf(n),
      text: clipText(lineText(ctx.lines, n)),
      inInSourceTestBlock: inVitestBlock(n),
      functionName: fnName,
      guardsReturn,
      onlyLogging,
    });
  }
}

/** `as any`, `as unknown as T`, `<any>x`, `: any`. */
function collectCasts(root: Node, ctx: Ctx): void {
  if (ctx.lang === 'javascript') return;
  walk(root, (n) => {
    let kind: string | null = null;
    if (n.type === 'as_expression') {
      const parts = named(n);
      const type = parts[parts.length - 1];
      const inner = parts[0];
      if (type?.type === 'predefined_type' && type.text === 'any') kind = 'as any';
      else if (inner?.type === 'as_expression' && named(inner)[named(inner).length - 1]?.text === 'unknown') kind = 'as unknown as';
    } else if (n.type === 'type_assertion') {
      const t = named(n)[0];
      if (t && /^<\s*any\s*>$/.test(t.text)) kind = '<any>';
    } else if (n.type === 'type_annotation') {
      const t = named(n)[0];
      if (t?.type === 'predefined_type' && t.text === 'any') kind = ': any';
    }
    if (!kind) return true;
    const line = ctx.lines[n.startPosition.row] ?? '';
    ctx.facts.suppressions.push({
      kind,
      tool: 'cast',
      scope: 'line',
      rules: [],
      range: rangeOf(n),
      text: clipText(n.text, 120),
      lineKey: collapseWhitespace(line),
    });
    return kind !== 'as unknown as';
  });
}

function collectMocks(root: Node, ctx: Ctx): void {
  const tests = ctx.facts.tests;
  walk(root, (n) => {
    if (n.type !== 'call_expression') return true;
    const fnText = (field(n, 'function')?.text ?? '').replace(/\s+/g, '');
    const a = args(n);
    let target: MockTarget | null = null;
    if (/^(?:jest|vi)\.(?:mock|doMock|unstable_mockModule)$/.test(fnText) && a[0]) {
      const s = stringContent(a[0]);
      if (s) target = { module: s.text, range: rangeOf(n), text: clipText(firstLine(n)) };
    } else if (/^(?:jest|vi|sinon)\.(?:spyOn|stub)$/.test(fnText) && a[0] && a[1]) {
      const s = stringContent(a[1]);
      if (s) target = { module: a[0].text, symbol: s.text, range: rangeOf(n), text: clipText(firstLine(n)) };
    }
    if (target) {
      const t = tests.find((x) => x.range.startLine <= target.range.startLine && x.range.endLine >= target.range.endLine);
      if (t) target.testId = t.id;
      ctx.facts.mocks.push(target);
    }
    return true;
  });
}

function collectImports(root: Node, ctx: Ctx): void {
  for (const s of named(root)) {
    if (s.type !== 'import_statement') continue;
    const src = field(s, 'source');
    if (!src) continue;
    const names = s.descendantsOfType(['import_specifier', 'identifier', 'namespace_import']).map((x) => (x as Node).text);
    ctx.facts.imports.push({ module: src.text.slice(1, -1), names, range: rangeOf(s) });
  }
}
