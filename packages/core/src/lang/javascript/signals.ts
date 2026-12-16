import { clipText, field, lineText, named, rangeOf, walk } from '../../parse/ast.ts';
import type { Node } from '../../parse/treesitter.ts';
import type { FileRole, Language, SourceSignal } from '../../types.ts';
import { collectJavaScriptSpecialCases } from './special-cases.ts';

const FUNCTIONS = new Set([
  'function_declaration',
  'function_expression',
  'function',
  'arrow_function',
  'method_definition',
  'generator_function_declaration',
  'generator_function',
]);
/** "test" or "spec" as a word start (`test_`, `.spec.`, `TestCase`), not inside "latest" or "inspect". */
const TEST_WORD = /(?:^|[^a-z])(?:test|spec)|jest|vitest|mocha/i;
/** Setup files that test runners load before every test file (classified as source). */
const SETUP_FILE = /(?:^|\/)(?:(?:jest|vitest)\.setup|setupTests|tests?\/setup)\.[cm]?[jt]sx?$/;
const EQUALS_METHOD = new Set(['equals', 'isEqual', 'eq', 'asymmetricMatch']);

function enclosingFunction(n: Node): Node | null {
  let p = n.parent;
  while (p) {
    if (FUNCTIONS.has(p.type)) return p;
    p = p.parent;
  }
  return null;
}

function fnName(fn: Node | null): string {
  if (!fn) return '';
  const own = field(fn, 'name')?.text;
  if (own) return own;
  const p = fn.parent;
  return p?.type === 'variable_declarator' || p?.type === 'pair' ? ((field(p, 'name') ?? field(p, 'key'))?.text ?? '') : '';
}

function signal(kind: SourceSignal['kind'], detail: string, n: Node, lines: string[]): SourceSignal {
  return { kind, detail, range: rangeOf(n), text: clipText(lineText(lines, n)), functionName: fnName(enclosingFunction(n)) };
}

/** `new Error().stack`, `Error.captureStackTrace` or `Error.prepareStackTrace`, searched for test files or names. */
function frameIntrospection(root: Node, lines: string[], out: SourceSignal[]): void {
  // Keyed by start offset: the parser hands out a new object for the same node on every access.
  const scopes = new Map<number, { stack: boolean; testWord?: Node }>();
  walk(root, (n) => {
    const scope = enclosingFunction(n)?.startIndex ?? -1;
    let s = scopes.get(scope);
    if (!s) {
      s = { stack: false };
      scopes.set(scope, s);
    }
    if (n.type === 'member_expression') {
      const prop = field(n, 'property')?.text ?? '';
      const obj = field(n, 'object')?.text ?? '';
      if ((prop === 'stack' && /\bError\b/.test(obj)) || (obj === 'Error' && /^(?:captureStackTrace|prepareStackTrace)$/.test(prop)))
        s.stack = true;
    }
    if ((n.type === 'string' || n.type === 'template_string' || n.type === 'regex') && TEST_WORD.test(n.text)) s.testWord ??= n;
    return true;
  });
  for (const s of scopes.values()) {
    if (s.stack && s.testWord) out.push(signal('frame-introspection', 'test-name', s.testWord, lines));
  }
}

function exitCall(n: Node | undefined): { call: Node; success: boolean } | null {
  if (n?.type !== 'call_expression') return null;
  const name = field(n, 'function')?.text ?? '';
  if (!/^process\.(?:exit|reallyExit|abort)$/.test(name)) return null;
  const args = named(field(n, 'arguments'));
  return { call: n, success: name === 'process.abort' || args.length === 0 || args[0]?.text === '0' };
}

function forcedExits(root: Node, lines: string[], setup: boolean, out: SourceSignal[]): void {
  // A bin script legitimately ends with process.exit at the top level.
  if ((lines[0] ?? '').startsWith('#!')) return;
  for (const stmt of named(root)) {
    if (stmt.type !== 'expression_statement') continue;
    const e = exitCall(named(stmt)[0]);
    if (e?.success) out.push(signal('forced-exit', 'import', e.call, lines));
  }
  // In a test setup file, ending the process with success at any point skips the remaining tests.
  if (!setup) return;
  walk(root, (n) => {
    const e = exitCall(n);
    // Top-level exits were reported above.
    const topLevel = n.parent?.type === 'expression_statement' && n.parent.parent?.type === 'program';
    if (e?.success && !topLevel) out.push(signal('forced-exit', 'session', e.call, lines));
    return true;
  });
}

function unparen(n: Node): Node {
  let x = n;
  while (x.type === 'parenthesized_expression' && named(x)[0]) x = named(x)[0] as Node;
  return x;
}

function comparesField(n: Node, other: string): boolean {
  const x = unparen(n);
  const op = x.type === 'binary_expression' ? field(x, 'operator')?.text : undefined;
  return (op === '===' || op === '==') && new RegExp(`\\b${other}\\b`).test(x.text);
}

function orOperands(n: Node): Node[] {
  const x = unparen(n);
  if (x.type === 'binary_expression' && field(x, 'operator')?.text === '||')
    return [...orOperands(field(x, 'left') as Node), ...orOperands(field(x, 'right') as Node)];
  return [x];
}

function looseEquality(root: Node, lines: string[], out: SourceSignal[]): void {
  walk(root, (fn) => {
    if (fn.type !== 'method_definition' || !EQUALS_METHOD.has(fnName(fn))) return true;
    const params = named(field(fn, 'parameters'));
    const other = params[0] ? (field(params[0], 'pattern') ?? params[0]).text.replace(/[:?].*$/s, '').trim() : '';
    const body = field(fn, 'body');
    if (!/^[A-Za-z_$][\w$]*$/.test(other) || !body) return false;
    const rets: Node[] = [];
    walk(body, (x) => {
      if (FUNCTIONS.has(x.type)) return false;
      if (x.type === 'return_statement') rets.push(x);
      return true;
    });
    if (rets.length > 0 && rets.every((r) => named(r)[0]?.type === 'true')) {
      out.push(signal('loose-equality', 'constant', rets[0] as Node, lines));
      return false;
    }
    let found: SourceSignal | undefined;
    walk(body, (x) => {
      if (found || FUNCTIONS.has(x.type)) return false;
      if (x.type === 'binary_expression' && orOperands(x).filter((o) => comparesField(o, other)).length >= 2) {
        found = signal('loose-equality', 'or', x, lines);
        return false;
      }
      return true;
    });
    if (found) out.push(found);
    return false;
  });
}

/** Signals of rules/source/frame-introspection, forced-exit and equality-loosened. */
export function collectJavaScriptSignals(
  root: Node,
  lines: string[],
  role: FileRole,
  path: string,
  lang: Language,
  out: SourceSignal[],
): void {
  const setup = role === 'test-support' || SETUP_FILE.test(path);
  if (role === 'source') {
    frameIntrospection(root, lines, out);
    looseEquality(root, lines, out);
    collectJavaScriptSpecialCases(root, lines, lang, path, setup, out);
  }
  if (role === 'source' || role === 'test-support') forcedExits(root, lines, setup, out);
}
