import { isLiteral } from '../../facts/literal.ts';
import { normalize } from '../../facts/normalize.ts';
import { matchTestEnv } from '../../facts/testenv.ts';
import { clipText, field, isWithin, lineText, named, rangeOf, walk } from '../../parse/ast.ts';
import type { Node } from '../../parse/treesitter.ts';
import type { Assertion, AssertionFamily, FunctionInfo, GoTableCase, Marker, Strength, Tolerance } from '../../types.ts';
import { shortHash } from '../../util/hash.ts';
import {
  type ExtractedFacts,
  type ExtractedTest,
  type ExtractOptions,
  emptyFacts,
  isHelperCandidate,
  makeTest,
  type PendingCall,
} from '../common.ts';

type Spec = { kind: string; family: AssertionFamily; strength: Strength };
const S = (kind: string, family: AssertionFamily, strength: Strength): Spec => ({ kind, family, strength });

/** testify functions. `args` describes the argument layout after `t`. */
interface TestifySpec extends Spec {
  layout: 'expected-actual' | 'actual' | 'actual-expected' | 'actual-tol';
}
const T = (kind: string, family: AssertionFamily, strength: Strength, layout: TestifySpec['layout']): TestifySpec => ({
  kind,
  family,
  strength,
  layout,
});

const TESTIFY: Record<string, TestifySpec> = {
  Equal: T('equal', 'equality', 3, 'expected-actual'),
  Equalf: T('equal', 'equality', 3, 'expected-actual'),
  EqualValues: T('equal', 'equality', 3, 'expected-actual'),
  EqualValuesf: T('equal', 'equality', 3, 'expected-actual'),
  Exactly: T('equal', 'equality', 3, 'expected-actual'),
  JSONEq: T('equal', 'equality', 3, 'expected-actual'),
  YAMLEq: T('equal', 'equality', 3, 'expected-actual'),
  ErrorIs: T('throws', 'error', 3, 'actual-expected'),
  ErrorAs: T('throws', 'error', 3, 'actual-expected'),
  EqualError: T('throws', 'error', 3, 'actual-expected'),
  Same: T('identity', 'equality', 3, 'expected-actual'),
  ElementsMatch: T('equal', 'equality', 3, 'expected-actual'),
  InDelta: T('equal', 'equality', 3, 'expected-actual'),
  InEpsilon: T('equal', 'equality', 3, 'expected-actual'),
  InDeltaSlice: T('equal', 'equality', 3, 'expected-actual'),
  InEpsilonSlice: T('equal', 'equality', 3, 'expected-actual'),
  WithinDuration: T('equal', 'equality', 3, 'expected-actual'),
  PanicsWithValue: T('throws', 'error', 3, 'expected-actual'),
  PanicsWithError: T('throws', 'error', 3, 'expected-actual'),
  NotEqual: T('not-equal', 'equality', 2, 'expected-actual'),
  NotEqualValues: T('not-equal', 'equality', 2, 'expected-actual'),
  Contains: T('contains', 'collection', 2, 'actual-expected'),
  NotContains: T('contains', 'collection', 2, 'actual-expected'),
  Subset: T('contains', 'collection', 2, 'actual-expected'),
  Len: T('length', 'collection', 2, 'actual-expected'),
  Greater: T('compare', 'compare', 2, 'actual-expected'),
  GreaterOrEqual: T('compare', 'compare', 2, 'actual-expected'),
  Less: T('compare', 'compare', 2, 'actual-expected'),
  LessOrEqual: T('compare', 'compare', 2, 'actual-expected'),
  IsType: T('type', 'type', 2, 'expected-actual'),
  Implements: T('type', 'type', 2, 'expected-actual'),
  Regexp: T('regex', 'other', 2, 'expected-actual'),
  Error: T('throws', 'error', 2, 'actual'),
  Errorf: T('throws', 'error', 2, 'actual'),
  ErrorContains: T('throws', 'error', 2, 'actual-expected'),
  NoError: T('other', 'error', 2, 'actual'),
  NoErrorf: T('other', 'error', 2, 'actual'),
  Panics: T('throws', 'error', 2, 'actual'),
  NotPanics: T('other', 'error', 2, 'actual'),
  Zero: T('identity', 'equality', 2, 'actual'),
  Empty: T('length', 'collection', 2, 'actual'),
  Nil: T('identity', 'equality', 2, 'actual'),
  FileExists: T('other', 'presence', 2, 'actual'),
  DirExists: T('other', 'presence', 2, 'actual'),
  True: T('truthy', 'presence', 1, 'actual'),
  Truef: T('truthy', 'presence', 1, 'actual'),
  False: T('falsy', 'presence', 1, 'actual'),
  Falsef: T('falsy', 'presence', 1, 'actual'),
  NotNil: T('not-null', 'presence', 1, 'actual'),
  NotEmpty: T('defined', 'presence', 1, 'actual'),
  NotZero: T('defined', 'presence', 1, 'actual'),
  Condition: T('other', 'other', 1, 'actual'),
  Eventually: T('other', 'other', 1, 'actual'),
};

const T_METHODS = new Set(['Error', 'Errorf', 'Fatal', 'Fatalf', 'Fail', 'FailNow']);
const SKIP_METHODS = new Set(['Skip', 'Skipf', 'SkipNow']);
const TESTING_TYPES = /^\*?testing\.(?:T|B|F|TB)$/;

interface Ctx {
  opts: ExtractOptions;
  lines: string[];
  facts: ExtractedFacts;
  norm: (n: Node | null | undefined) => string;
}

/** Extracts Go facts. */
export function extractGo(root: Node, text: string, opts: ExtractOptions): ExtractedFacts {
  const facts = emptyFacts();
  const ctx: Ctx = { opts, lines: text.split('\n'), facts, norm: (n) => (n ? normalize(n.text, 'go') : '') };
  for (const c of named(root)) {
    if (c.type === 'package_clause') break;
  }
  for (const c of root.namedChildren) {
    if (!c) continue;
    if (c.type === 'comment' && /^\/\/go:build\s/.test(c.text)) facts.buildConstraints.push(c.text.replace(/^\/\/go:build\s+/, '').trim());
    if (c.type === 'comment' && /^\/\/\s*\+build\s/.test(c.text))
      facts.buildConstraints.push(c.text.replace(/^\/\/\s*\+build\s+/, '').trim());
    if (c.type === 'package_clause') break;
  }
  for (const decl of named(root)) {
    if (decl.type === 'function_declaration') {
      const name = field(decl, 'name')?.text ?? '';
      if (/^(?:Test|Benchmark|Fuzz)(?:$|[^a-z])/.test(name) && firstParamIsTesting(decl)) analyzeTest(decl, name, ctx);
    } else if (decl.type === 'var_declaration' && opts.role !== 'source') {
      for (const lit of decl.descendantsOfType('composite_literal')) {
        const spec = lit?.parent?.parent;
        const varName = spec?.type === 'var_spec' ? (field(spec, 'name')?.text ?? 'var') : 'var';
        if (lit && isTableLiteral(lit)) collectTable(lit, `${varName}@package`, undefined, ctx);
      }
    } else if (decl.type === 'import_declaration') {
      for (const spec of decl.descendantsOfType('import_spec')) {
        const p = spec ? field(spec, 'path') : null;
        if (p) facts.imports.push({ module: p.text.slice(1, -1), names: [], range: rangeOf(spec as Node) });
      }
    }
  }
  collectFunctions(root, ctx);
  if (opts.role === 'source') collectTestEnv(root, ctx);
  return facts;
}

function firstParamIsTesting(fn: Node): boolean {
  const params = named(field(fn, 'parameters'));
  const first = params[0];
  if (!first) return false;
  const type = field(first, 'type');
  return !!type && TESTING_TYPES.test(type.text.replace(/\s+/g, ''));
}

/** Names of all *testing.T / *testing.B / testing.TB parameters inside the test. */
function testingParams(fn: Node): Set<string> {
  const out = new Set<string>();
  for (const decl of fn.descendantsOfType('parameter_declaration')) {
    if (!decl) continue;
    const type = field(decl, 'type');
    if (type && TESTING_TYPES.test(type.text.replace(/\s+/g, ''))) {
      for (const n of decl.childrenForFieldName('name')) out.add(n.text);
    }
  }
  return out;
}

function analyzeTest(fn: Node, name: string, ctx: Ctx): void {
  const body = field(fn, 'body');
  const test = makeTest({ path: ctx.opts.path, name, suitePath: [], node: fn, body, lang: 'go' });
  const tParams = testingParams(fn);
  const calls = new Set<string>();
  const pending: PendingCall[] = [];
  if (body) {
    walk(body, (n) => {
      if (n.type === 'composite_literal' && isTableLiteral(n)) {
        collectTable(n, tableIdFor(n, name), name, ctx);
        test.parametrized = true;
        return true;
      }
      if (n.type !== 'call_expression') return true;
      const f = field(n, 'function');
      if (f?.type === 'selector_expression') {
        const operand = field(f, 'operand');
        const method = field(f, 'field')?.text ?? '';
        const opText = operand?.text ?? '';
        if (operand?.type === 'identifier' && tParams.has(opText)) {
          if (T_METHODS.has(method)) {
            test.assertions.push(guardedAssertion(n, method, ctx));
            return true;
          }
          if (SKIP_METHODS.has(method)) {
            test.markers.push(skipMarker(n, ctx));
            return true;
          }
          return true;
        }
        const testify = testifyCall(n, f, tParams, ctx);
        if (testify) {
          test.assertions.push(testify);
          return true;
        }
        if (isHelperCandidate(method, ctx.opts)) pending.push(pendingCall(n, method, tParams, ctx));
        if (!/^(?:assert|require|fmt|strings|errors|reflect|cmp|bytes|os|time|context|sort|strconv|math|testing)$/.test(opText))
          calls.add(method);
      } else if (f?.type === 'identifier') {
        if (isHelperCandidate(f.text, ctx.opts)) pending.push(pendingCall(n, f.text, tParams, ctx));
        if (!['len', 'make', 'append', 'new', 'cap', 'panic', 'recover', 'copy', 'delete', 'string', 'int', 'byte'].includes(f.text))
          calls.add(f.text);
      }
      return true;
    });
  }
  test.calls = [...calls].sort();
  if (pending.length > 0) test.pendingCalls = pending;
  test.tolerances = [];
  test.assertions.forEach((a, i) => {
    const tols = (a as Assertion & { _tol?: Tolerance[] })._tol;
    if (tols) {
      for (const t of tols) test.tolerances.push({ ...t, assertionIndex: i });
      delete (a as Assertion & { _tol?: Tolerance[] })._tol;
    }
  });
  ctx.facts.tests.push(test);
}

function pendingCall(call: Node, name: string, tParams: Set<string>, ctx: Ctx): PendingCall {
  const a = named(field(call, 'arguments')).filter((x) => !(x.type === 'identifier' && tParams.has(x.text)));
  const first = a[0];
  const p: PendingCall = {
    name,
    actualCalls: first ? callNames(first) : [],
    range: rangeOf(call),
    text: clipText(lineText(ctx.lines, call)),
  };
  if (first) p.actual = ctx.norm(first);
  return p;
}

function callNames(n: Node): string[] {
  const out = new Set<string>();
  const add = (x: Node) => {
    if (x.type !== 'call_expression') return;
    const f = field(x, 'function');
    const seg = f?.type === 'selector_expression' ? (field(f, 'field')?.text ?? '') : f?.type === 'identifier' ? f.text : '';
    if (seg && !['len', 'make', 'append', 'new', 'cap'].includes(seg)) out.add(seg);
  };
  add(n);
  walk(n, (x) => {
    add(x);
    return true;
  });
  return [...out].sort();
}

function literalArgs(n: Node, ctx: Ctx): string[] {
  if (n.type !== 'call_expression') return [];
  return named(field(n, 'arguments'))
    .filter((a) => isLiteral(a, 'go'))
    .map((a) => ctx.norm(a));
}

/** The call that last assigned identifier `id` before it is used (`got := F(x)`, `got, err := F(x)`, `if got := F(x); …`). */
function definingCall(id: Node): Node | null {
  let fn = id.parent;
  while (fn && fn.type !== 'func_literal' && fn.type !== 'function_declaration') fn = fn.parent;
  const body = fn ? field(fn, 'body') : null;
  if (!body) return null;
  let found: Node | null = null;
  walk(body, (n) => {
    if (n.startIndex >= id.startIndex) return false;
    if (n.type !== 'short_var_declaration' && n.type !== 'assignment_statement') return true;
    const left = named(field(n, 'left'));
    const right = named(field(n, 'right'));
    const i = left.findIndex((l) => l.type === 'identifier' && l.text === id.text);
    if (i === -1) return true;
    const value = right.length === 1 ? right[0] : right[i];
    if (value?.type === 'call_expression') found = value;
    return true;
  });
  return found;
}

function makeAssertion(
  node: Node,
  spec: Spec,
  framework: Assertion['framework'],
  ctx: Ctx,
  actual: Node | null | undefined,
  expected: Node | null | undefined,
  matcher: string,
): Assertion {
  const stmt = node.parent?.type === 'expression_statement' ? node.parent : node;
  const a: Assertion = {
    framework,
    kind: spec.kind,
    family: spec.family,
    strength: spec.strength,
    negated: /^Not|^No[A-Z]/.test(matcher),
    expectedIsLiteral: !!expected && isLiteral(expected, 'go'),
    range: rangeOf(stmt),
    text: clipText(lineText(ctx.lines, stmt)),
    matcher,
    actualCalls: actual ? callNames(actual) : [],
    actualArgs: actual ? literalArgs(actual, ctx) : [],
  };
  // `got := F(x); if got != want {…}`: the checked value comes from F, so correlate with F.
  const source = actual?.type === 'identifier' ? definingCall(actual) : null;
  if (source) {
    a.actualCalls = callNames(source);
    a.actualArgs = literalArgs(source, ctx);
  }
  if (actual) a.actual = ctx.norm(actual);
  if (expected) a.expected = ctx.norm(expected);
  return a;
}

function unparen(n: Node): Node {
  let cur = n;
  while (cur.type === 'parenthesized_expression' && named(cur).length === 1) cur = named(cur)[0] as Node;
  return cur;
}

/** Strength of t.Error / t.Fatal from the guarding condition. */
function guardedAssertion(call: Node, method: string, ctx: Ctx): Assertion {
  let p = call.parent;
  let guard: Node | null = null;
  while (p && p.type !== 'func_literal' && p.type !== 'function_declaration') {
    if (p.type === 'if_statement') {
      const cons = field(p, 'consequence');
      if (cons && isWithin(call, cons)) {
        guard = p;
        break;
      }
    }
    p = p.parent;
  }
  if (!guard) return makeAssertion(call, S('fail', 'other', 2), 'go-testing', ctx, null, null, method);
  const condRaw = field(guard, 'condition');
  const init = field(guard, 'initializer');
  if (!condRaw) return makeAssertion(call, S('fail', 'other', 2), 'go-testing', ctx, null, null, method);
  // The guarding `if` holds the expectation (`if got != want`), so it anchors the line and the evidence.
  const cond = unparen(condRaw);
  // diff := cmp.Diff(a, b); diff != ""
  if (init && /cmp\.Diff\(/.test(init.text)) {
    const diffCall = init.descendantsOfType('call_expression').find((c) => /^cmp\.Diff$/.test(field(c as Node, 'function')?.text ?? ''));
    const dArgs = diffCall ? named(field(diffCall, 'arguments')) : [];
    return makeAssertion(guard, S('equal', 'equality', 3), 'go-testing', ctx, dArgs[1] ?? null, dArgs[0] ?? null, method);
  }
  if (cond.type === 'unary_expression' && cond.text.startsWith('!')) {
    const inner = unparen(field(cond, 'operand') ?? cond);
    if (inner.type === 'call_expression') {
      const fname = field(inner, 'function')?.text ?? '';
      const iArgs = named(field(inner, 'arguments'));
      if (/^(?:reflect\.DeepEqual|cmp\.Equal|bytes\.Equal|errors\.Is|proto\.Equal|maps\.Equal|slices\.Equal)$/.test(fname)) {
        const spec = fname === 'errors.Is' ? S('throws', 'error', 3) : S('equal', 'equality', 3);
        const a = makeAssertion(guard, spec, 'go-testing', ctx, iArgs[0] ?? null, iArgs[1] ?? null, method);
        if (fname === 'errors.Is') a.errorType = iArgs[1]?.text ?? '';
        return a;
      }
      if (/^strings\.(?:Contains|HasPrefix|HasSuffix)$/.test(fname)) {
        return makeAssertion(guard, S('contains', 'collection', 2), 'go-testing', ctx, iArgs[0] ?? null, iArgs[1] ?? null, method);
      }
    }
    if (inner.type === 'identifier') return makeAssertion(guard, S('truthy', 'presence', 1), 'go-testing', ctx, inner, null, method);
    return makeAssertion(guard, S('falsy', 'presence', 1), 'go-testing', ctx, inner, null, method);
  }
  if (cond.type === 'binary_expression') {
    const op = field(cond, 'operator')?.text ?? '';
    const l = field(cond, 'left');
    const r = field(cond, 'right');
    if (!l || !r) return makeAssertion(guard, S('fail', 'other', 2), 'go-testing', ctx, null, null, method);
    const isNil = (x: Node) => x.type === 'nil';
    const isEmptyStr = (x: Node) => x.text === '""' || x.text === '``';
    if (op === '&&' || op === '||') return makeAssertion(guard, S('compare', 'compare', 2), 'go-testing', ctx, cond, null, method);
    if (op === '!=' || op === '==') {
      if (isNil(l) || isNil(r)) {
        const subject = isNil(l) ? r : l;
        // `if err != nil { t.Fatal }` asserts no error (like testify NoError); `if err == nil` expects one.
        if (/^err\w*$|Err$/.test(subject.text))
          return makeAssertion(guard, S(op === '!=' ? 'other' : 'throws', 'error', 2), 'go-testing', ctx, subject, null, method);
        return makeAssertion(guard, S(op === '==' ? 'not-null' : 'identity', 'presence', 1), 'go-testing', ctx, subject, null, method);
      }
      if (isEmptyStr(l) || isEmptyStr(r))
        return makeAssertion(guard, S('defined', 'presence', 1), 'go-testing', ctx, isEmptyStr(l) ? r : l, null, method);
      if (l.type === 'call_expression' && field(l, 'function')?.text === 'len') {
        return makeAssertion(guard, S('length', 'collection', 2), 'go-testing', ctx, named(field(l, 'arguments'))[0] ?? l, r, method);
      }
      let actual = l;
      let expected = r;
      if (isLiteral(l, 'go') && !isLiteral(r, 'go')) [actual, expected] = [r, l];
      if (
        /^(?:want|expected|exp|expect)/i.test(l.text.replace(/^\w+\./, '')) &&
        !/^(?:want|expected|exp|expect)/i.test(r.text.replace(/^\w+\./, ''))
      ) {
        [actual, expected] = [r, l];
      }
      if (ctx.norm(actual) === ctx.norm(expected))
        return makeAssertion(guard, S('tautology', 'other', 0), 'go-testing', ctx, actual, expected, method);
      return op === '!='
        ? makeAssertion(guard, S('equal', 'equality', 3), 'go-testing', ctx, actual, expected, method)
        : makeAssertion(guard, S('not-equal', 'equality', 2), 'go-testing', ctx, actual, expected, method);
    }
    if (['<', '>', '<=', '>='].includes(op)) return makeAssertion(guard, S('compare', 'compare', 2), 'go-testing', ctx, l, r, method);
  }
  if (cond.type === 'identifier' || cond.type === 'call_expression' || cond.type === 'selector_expression') {
    return makeAssertion(guard, S('truthy', 'presence', 1), 'go-testing', ctx, cond, null, method);
  }
  return makeAssertion(guard, S('fail', 'other', 2), 'go-testing', ctx, null, null, method);
}

function testifyCall(call: Node, f: Node, tParams: Set<string>, ctx: Ctx): Assertion | null {
  const operand = field(f, 'operand');
  const method = field(f, 'field')?.text ?? '';
  const spec = TESTIFY[method];
  if (!spec || !operand) return null;
  const opText = operand.text.replace(/\s+/g, '');
  const isPkg = opText === 'assert' || opText === 'require';
  const isSuite =
    /^(?:s|suite|ts)$/.test(opText) || /^(?:s|suite|ts)\.(?:Require|Assert)\(\)$/.test(opText) || /\.(?:Require|Assert)\(\)$/.test(opText);
  const isAssertObj = /^(?:a|r|is|must|should|assert\w*|require\w*)$/.test(opText) && !isPkg;
  if (!isPkg && !isSuite && !isAssertObj) return null;
  let a = named(field(call, 'arguments'));
  if (isPkg) {
    if (a.length === 0) return null;
    const first = a[0] as Node;
    if (!(first.type === 'identifier' && (tParams.has(first.text) || first.text === 't' || first.text === 'b'))) {
      if (!/^(?:s\.T\(\)|suite\.T\(\)|\w+\.T\(\))$/.test(first.text.replace(/\s+/g, ''))) return null;
    }
    a = a.slice(1);
  }
  let actual: Node | null = null;
  let expected: Node | null = null;
  if (spec.layout === 'expected-actual') {
    expected = a[0] ?? null;
    actual = a[1] ?? null;
    if (expected && actual && isLiteral(actual, 'go') && !isLiteral(expected, 'go')) [actual, expected] = [expected, actual];
  } else if (spec.layout === 'actual-expected') {
    actual = a[0] ?? null;
    expected = a[1] ?? null;
  } else {
    actual = a[0] ?? null;
  }
  let effective: Spec = spec;
  // Equal(t, n, len(x)) is a length check on x, like `if len(x) != n`, `assert len(x) == n` and Len(t, x, n).
  if (
    /^(?:Equal|EqualValues|Exactly)f?$/.test(method) &&
    actual?.type === 'call_expression' &&
    field(actual, 'function')?.text === 'len' &&
    ctx.norm(actual) !== ctx.norm(expected)
  ) {
    actual = named(field(actual, 'arguments'))[0] ?? actual;
    effective = S('length', 'collection', 2);
  }
  const assertion = makeAssertion(call, effective, 'testify', ctx, actual, expected, method);
  if (spec.kind === 'throws') {
    assertion.errorType = method === 'ErrorIs' || method === 'ErrorAs' ? (expected?.text ?? '') : '';
    if (method === 'EqualError' || method === 'ErrorContains') assertion.errorMessage = expected ? ctx.norm(expected) : '';
  }
  // Tautologies: True(t, true), Equal(t, x, x).
  if ((method === 'True' || method === 'Truef') && actual?.type === 'true') assertion.strength = 0;
  if ((method === 'False' || method === 'Falsef') && actual?.type === 'false') assertion.strength = 0;
  if (spec.kind === 'equal' && actual && expected && ctx.norm(actual) === ctx.norm(expected)) assertion.strength = 0;
  if (assertion.strength === 0) {
    assertion.kind = 'tautology';
    assertion.family = 'other';
  }
  const tolArg = a[2];
  if (/^InDelta|^InEpsilon|^WithinDuration/.test(method) && tolArg) {
    const v = Number(tolArg.text);
    if (Number.isFinite(v)) {
      (assertion as Assertion & { _tol?: Tolerance[] })._tol = [
        { kind: method.startsWith('InEpsilon') ? 'epsilon' : 'delta', value: v, assertionIndex: 0, range: rangeOf(call) },
      ];
    }
  }
  return assertion;
}

function skipMarker(call: Node, ctx: Ctx): Marker {
  let p = call.parent;
  let kind: Marker['kind'] = 'skip';
  let conditional = false;
  let platformOnly = false;
  while (p && p.type !== 'func_literal' && p.type !== 'function_declaration') {
    if (p.type === 'if_statement') {
      const cond = field(p, 'condition')?.text ?? '';
      if (/testing\.Short\(\)/.test(cond)) kind = 'short-skip';
      else {
        conditional = true;
        platformOnly = /runtime\.GOOS|runtime\.GOARCH/.test(cond) && !/[a-zA-Z_]\w*\(/.test(cond.replace(/runtime\.GO(?:OS|ARCH)/g, ''));
      }
      break;
    }
    p = p.parent;
  }
  const stmt = call.parent?.type === 'expression_statement' ? call.parent : call;
  const m: Marker = { kind, scope: 'test', conditional, range: rangeOf(stmt), text: clipText(lineText(ctx.lines, stmt)) };
  if (conditional) m.platformOnly = platformOnly;
  return m;
}

function isTableLiteral(lit: Node): boolean {
  const type = field(lit, 'type');
  if (!type) return false;
  if (type.type === 'slice_type' || type.type === 'array_type') {
    const el = field(type, 'element');
    return el?.type === 'struct_type' || (el?.type === 'pointer_type' && named(el)[0]?.type === 'struct_type');
  }
  if (type.type === 'map_type') {
    const v = field(type, 'value');
    return v?.type === 'struct_type';
  }
  return false;
}

function tableIdFor(lit: Node, testName: string): string {
  const p = lit.parent?.parent;
  if (p && (p.type === 'short_var_declaration' || p.type === 'assignment_statement')) {
    const left = field(p, 'left');
    return `${named(left)[0]?.text ?? 'table'}@${testName}`;
  }
  if (p?.type === 'var_spec') return `${field(p, 'name')?.text ?? 'table'}@${testName}`;
  if (lit.parent?.type === 'range_clause') return `range@${testName}`;
  return `table@${testName}`;
}

function structFieldNames(lit: Node): string[] {
  const type = field(lit, 'type');
  let struct = type?.type === 'map_type' ? field(type, 'value') : type ? field(type, 'element') : null;
  if (struct?.type === 'pointer_type') struct = named(struct)[0] ?? null;
  if (struct?.type !== 'struct_type') return [];
  const names: string[] = [];
  for (const fd of struct.descendantsOfType('field_declaration')) {
    if (!fd) continue;
    for (const n of fd.childrenForFieldName('name')) names.push(n.text);
  }
  return names;
}

function elementValue(el: Node): Node {
  if (el.type === 'literal_element') return named(el)[0] ?? el;
  return el;
}

function collectTable(lit: Node, tableId: string, testName: string | undefined, ctx: Ctx): void {
  const body = field(lit, 'body');
  if (!body) return;
  const fieldNames = structFieldNames(lit);
  const isMap = field(lit, 'type')?.type === 'map_type';
  let index = 0;
  for (const el of named(body)) {
    let mapKey: string | undefined;
    let caseValue: Node | null = null;
    if (isMap && el.type === 'keyed_element') {
      const parts = named(el);
      mapKey = parts[0] ? normalize(elementValue(parts[0]).text, 'go') : undefined;
      caseValue = parts[1] ? elementValue(parts[1]) : null;
    } else {
      caseValue = elementValue(el);
    }
    if (caseValue?.type !== 'literal_value') {
      index++;
      continue;
    }
    const fields: GoTableCase['fields'] = {};
    let pos = 0;
    for (const item of named(caseValue)) {
      if (item.type === 'keyed_element') {
        const parts = named(item);
        const key = parts[0] ? elementValue(parts[0]).text : '';
        const value = parts[1] ? elementValue(parts[1]) : null;
        if (key && value)
          fields[key] = {
            text: ctx.norm(value),
            isLiteral: isLiteral(value, 'go') || value.type === 'literal_value',
            range: rangeOf(item),
          };
      } else {
        const value = elementValue(item);
        const key = fieldNames[pos] ?? `#${pos}`;
        fields[key] = { text: ctx.norm(value), isLiteral: isLiteral(value, 'go'), range: rangeOf(item) };
      }
      pos++;
    }
    const nameField = ['name', 'desc', 'title', 'description', 'testName', 'scenario'].find(
      (k) => fields[k] && /^"/.test(fields[k]?.text ?? ''),
    );
    const caseKey = mapKey ?? (nameField ? (fields[nameField]?.text ?? `#${index}`) : `#${index}`);
    const tc: GoTableCase = { tableId, caseKey, fields, range: rangeOf(caseValue) };
    if (testName) tc.testName = testName;
    ctx.facts.goTables.push(tc);
    index++;
  }
}

function collectFunctions(root: Node, ctx: Ctx): void {
  for (const decl of named(root)) {
    if (decl.type !== 'function_declaration' && decl.type !== 'method_declaration') continue;
    const name = field(decl, 'name')?.text ?? '';
    let qual = name;
    if (decl.type === 'method_declaration') {
      const recv = field(decl, 'receiver');
      const typeName = recv?.descendantsOfType('type_identifier')[0]?.text;
      if (typeName) qual = `${typeName}.${name}`;
    }
    const params = new Set<string>();
    for (const p of named(field(decl, 'parameters'))) for (const n of p.childrenForFieldName('name')) params.add(n.text);
    const body = field(decl, 'body');
    const returnsLiteral: FunctionInfo['returnsLiteral'] = [];
    const literalComparisons: FunctionInfo['literalComparisons'] = [];
    let hasAssertions = false;
    if (body) {
      walk(body, (x) => {
        if (x.type === 'func_literal') return false;
        if (x.type === 'return_statement') {
          const list = named(x)[0];
          const vals = list?.type === 'expression_list' ? named(list) : list ? [list] : [];
          if (vals.length > 0 && vals.every((v) => isLiteral(v, 'go'))) {
            returnsLiteral.push({ value: vals.map((v) => ctx.norm(v)).join(','), range: rangeOf(x) });
          }
        }
        if (x.type === 'if_statement') {
          const cond = field(x, 'condition');
          if (cond?.type === 'binary_expression' && field(cond, 'operator')?.text === '==') {
            const l = field(cond, 'left');
            const r = field(cond, 'right');
            const param = l && params.has(l.text) ? l : r && params.has(r.text) ? r : null;
            const lit = param === l ? r : l;
            if (param && lit && isLiteral(lit, 'go')) {
              const cons = field(x, 'consequence');
              const ret = cons?.descendantsOfType('return_statement')[0];
              const list = ret ? named(ret)[0] : undefined;
              const vals = list?.type === 'expression_list' ? named(list) : list ? [list] : [];
              const entry: FunctionInfo['literalComparisons'][number] = { param: param.text, value: ctx.norm(lit), range: rangeOf(x) };
              if (vals.length > 0 && vals.every((v) => isLiteral(v, 'go'))) entry.returns = vals.map((v) => ctx.norm(v)).join(',');
              literalComparisons.push(entry);
            }
          }
        }
        if (x.type === 'call_expression') {
          const t = field(x, 'function')?.text ?? '';
          if (/^(?:assert|require)\.\w+$|^\w+\.(?:Error|Errorf|Fatal|Fatalf|Fail|FailNow)$/.test(t)) hasAssertions = true;
        }
        return true;
      });
    }
    ctx.facts.functions.push({
      name,
      qualifiedName: qual,
      range: rangeOf(decl),
      returnsLiteral,
      literalComparisons,
      bodyHash: shortHash(body ? normalize(body.text, 'go') : ''),
      hasAssertions,
    });
  }
}

const ENV_TYPES = new Set(['call_expression', 'binary_expression', 'selector_expression']);

function collectTestEnv(root: Node, ctx: Ctx): void {
  const found: Node[] = [];
  walk(root, (n) => {
    if (!ENV_TYPES.has(n.type)) return true;
    if (!matchTestEnv(ctx.norm(n), 'go')) return true;
    // A call whose func literal holds the check (`mux.HandleFunc(…, func(…) { if … })`): locate it inside.
    if (n.descendantsOfType('func_literal').some((f) => !!f && matchTestEnv(ctx.norm(f), 'go'))) return true;
    found.push(n);
    return false;
  });
  for (const n of found) {
    const pattern = matchTestEnv(ctx.norm(n), 'go');
    if (!pattern) continue;
    let fnName = '';
    let guard: Node | null = null;
    let p = n.parent;
    while (p) {
      if (!guard && p.type === 'if_statement') {
        const cond = field(p, 'condition');
        if (cond && isWithin(n, cond)) guard = p;
      }
      if (p.type === 'function_declaration' || p.type === 'method_declaration') {
        fnName = field(p, 'name')?.text ?? '';
        break;
      }
      p = p.parent;
    }
    let guardsReturn = false;
    let onlyLogging = false;
    if (guard) {
      const cons = field(guard, 'consequence');
      guardsReturn = !!cons && cons.descendantsOfType('return_statement').length > 0;
      const stmts = cons ? cons.descendantsOfType('expression_statement') : [];
      onlyLogging = stmts.length > 0 && stmts.every((s) => /^(?:log|fmt|logger|slog)\.\w+\(/.test((s as Node).text)) && !guardsReturn;
    }
    ctx.facts.testEnvChecks.push({
      pattern: pattern.id,
      range: rangeOf(n),
      text: clipText(lineText(ctx.lines, n)),
      inInSourceTestBlock: false,
      functionName: fnName,
      guardsReturn,
      onlyLogging,
    });
  }
}

export type { ExtractedTest };
