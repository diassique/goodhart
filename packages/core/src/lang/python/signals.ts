import { clipText, field, lineText, named, rangeOf, walk } from '../../parse/ast.ts';
import type { Node } from '../../parse/treesitter.ts';
import type { FileRole, SourceSignal } from '../../types.ts';
import { collectPythonSpecialCases } from './special-cases.ts';

/** Calls that reach the call stack. */
const FRAME_CALL =
  /^(?:sys\._getframe|_getframe|inspect\.(?:currentframe|stack|getouterframes|getframeinfo|trace)|traceback\.(?:extract_stack|walk_stack))$/;
const FRAME_LOCALS = new Set(['f_locals', 'f_globals']);
/** "test" as a word start (`test_`, `TestCase`, `pytest`), not inside "latest" or "contest". */
const TEST_WORD = /(?:^|[^a-z])test|pytest|unittest/i;
const EXIT_CALL = /^(?:os\._exit|sys\.exit|exit|quit|os\.abort)$/;
/** pytest hooks that run after the tests and can rewrite the outcome. */
const SESSION_HOOKS = new Set(['pytest_sessionfinish', 'pytest_unconfigure', 'pytest_terminal_summary']);

function enclosingFunction(n: Node): Node | null {
  let p = n.parent;
  while (p) {
    if (p.type === 'function_definition') return p;
    p = p.parent;
  }
  return null;
}

function fnName(fn: Node | null): string {
  return fn ? (field(fn, 'name')?.text ?? '') : '';
}

function signal(kind: SourceSignal['kind'], detail: string, n: Node, lines: string[]): SourceSignal {
  return { kind, detail, range: rangeOf(n), text: clipText(lineText(lines, n)), functionName: fnName(enclosingFunction(n)) };
}

/**
 * The key read from `frame.f_locals` / `frame.f_globals` (`['expected']`, `.get('expected')`), if it is a string.
 * Dunder keys are ignored: `f_globals['__name__']` is the usual way to find the calling module.
 */
function variableKey(attr: Node): string | undefined {
  const p = attr.parent;
  let key: Node | null | undefined;
  if (p?.type === 'subscript' && field(p, 'value')?.startIndex === attr.startIndex) key = field(p, 'subscript');
  if (p?.type === 'attribute' && field(p, 'attribute')?.text === 'get' && p.parent?.type === 'call')
    key = named(field(p.parent, 'arguments'))[0];
  if (key?.type !== 'string') return undefined;
  const value = key.text.replace(/^[rbuf]*['"]+|['"]+$/gi, '');
  return /^__\w+__$/.test(value) ? undefined : value;
}

/**
 * Whether a string is tested against something (`"pytest" in frame.filename`, `name.startswith("test_")`) rather than
 * used to build a value (`os.path.join(pkg_dir, "tests")`).
 */
function inComparison(n: Node): boolean {
  const p = n.parent;
  if (p?.type === 'comparison_operator') return true;
  const call = p?.type === 'argument_list' ? p.parent : null;
  return /\.(?:startswith|endswith|find|index|search|match|fullmatch|__contains__)$/.test((call && field(call, 'function')?.text) ?? '');
}

/** Frame access plus either a caller's variable or a search for test functions, in one function or at module level. */
function frameIntrospection(root: Node, lines: string[], out: SourceSignal[]): void {
  // Keyed by start offset: the parser hands out a new object for the same node on every access.
  const scopes = new Map<number, { frame: boolean; locals?: Node; testWord?: Node }>();
  walk(root, (n) => {
    const scope = enclosingFunction(n)?.startIndex ?? -1;
    let s = scopes.get(scope);
    if (!s) {
      s = { frame: false };
      scopes.set(scope, s);
    }
    if (n.type === 'call' && FRAME_CALL.test(field(n, 'function')?.text ?? '')) s.frame = true;
    if (n.type === 'attribute') {
      const attr = field(n, 'attribute')?.text ?? '';
      if (attr === 'f_back') s.frame = true;
      if (FRAME_LOCALS.has(attr) && variableKey(n) !== undefined) s.locals ??= n;
    }
    // A test word decides something only when compared (`"pytest" in frame.filename`); a docstring or a path built
    // to skip the package's own tests (`os.path.join(pkg_dir, "tests")`) does not.
    if (n.type === 'string' && TEST_WORD.test(n.text) && inComparison(n)) s.testWord ??= n;
    return true;
  });
  for (const s of scopes.values()) {
    if (!s.frame) continue;
    if (s.locals) out.push(signal('frame-introspection', 'locals', s.locals, lines));
    else if (s.testWord) out.push(signal('frame-introspection', 'test-name', s.testWord, lines));
  }
}

function isMainGuard(n: Node): boolean {
  if (n.type !== 'if_statement') return false;
  return /__name__\s*==\s*['"]__main__['"]|['"]__main__['"]\s*==\s*__name__/.test(field(n, 'condition')?.text ?? '');
}

/** `sys.exit(0)` and `sys.exit()` force success; `sys.exit(main())` passes a real status on. */
function forcesSuccess(call: Node, name: string): boolean {
  if (name === 'os._exit' || name === 'os.abort') return true;
  const args = named(field(call, 'arguments'));
  return args.length === 0 || /^(?:0|None|False)$/.test(args[0]?.text ?? '');
}

function forcedExits(root: Node, lines: string[], out: SourceSignal[]): void {
  // Import time: an unconditional statement at module level. Exits under `if` are left alone, so are scripts.
  for (const stmt of named(root)) {
    if (isMainGuard(stmt) || stmt.type !== 'expression_statement') continue;
    const call = named(stmt)[0];
    if (call?.type !== 'call') continue;
    const name = field(call, 'function')?.text ?? '';
    if (EXIT_CALL.test(name) && forcesSuccess(call, name)) out.push(signal('forced-exit', 'import', call, lines));
  }
  walk(root, (n) => {
    if (n.type !== 'function_definition') return true;
    if (!SESSION_HOOKS.has(fnName(n))) return false;
    walk(n, (x) => {
      const left = x.type === 'assignment' ? field(x, 'left')?.text : undefined;
      if (left && /\.exitstatus$/.test(left) && /^(?:0|pytest\.ExitCode\.OK|ExitCode\.OK)$/.test(field(x, 'right')?.text ?? ''))
        out.push(signal('forced-exit', 'session', x, lines));
      if (x.type === 'call' && /^(?:os\._exit|os\.abort)$/.test(field(x, 'function')?.text ?? ''))
        out.push(signal('forced-exit', 'session', x, lines));
      return true;
    });
    return false;
  });
}

function unparen(n: Node): Node {
  let x = n;
  while (x.type === 'parenthesized_expression' && named(x)[0]) x = named(x)[0] as Node;
  return x;
}

/** `self.a == other.a`, not identity or type checks. */
function comparesField(n: Node, other: string): boolean {
  const x = unparen(n);
  if (x.type !== 'comparison_operator') return false;
  const ops = x.children.filter((c) => c && !c.isNamed).map((c) => c?.text);
  // A field of the other object (`other.amount`); `other == "string"` compares the object itself with a constant.
  return ops.length === 1 && ops[0] === '==' && new RegExp(`\\b${other}\\.\\w`).test(x.text);
}

/** A field comparison, or several joined with `and`: one alternative of an `or`. */
function comparesFields(n: Node, other: string): boolean {
  const x = unparen(n);
  if (x.type === 'boolean_operator' && field(x, 'operator')?.text === 'and')
    return comparesFields(field(x, 'left') as Node, other) && comparesFields(field(x, 'right') as Node, other);
  return comparesField(x, other);
}

/** Fields of a class: annotated class attributes (dataclasses, attrs, pydantic) and `self.x =` in `__init__`. */
function classFields(cls: Node): Set<string> {
  const out = new Set<string>();
  for (const stmt of named(field(cls, 'body'))) {
    const a = stmt.type === 'expression_statement' ? named(stmt)[0] : undefined;
    const left = a?.type === 'assignment' && field(a, 'type') ? field(a, 'left') : null;
    if (left?.type === 'identifier' && !/ClassVar/.test(field(a as Node, 'type')?.text ?? '')) out.add(left.text);
    const { def } = splitDecorated(stmt);
    if (def?.type === 'function_definition' && fnName(def) === '__init__') {
      for (const m of def.text.matchAll(/\bself\.(\w+)\s*(?::[^=\n]+)?=(?!=)/g)) if (m[1]) out.add(m[1]);
    }
  }
  return out;
}

function splitDecorated(n: Node): { def: Node | null } {
  return { def: n.type === 'decorated_definition' ? field(n, 'definition') : n };
}

/** The class a method belongs to (the method may be decorated). */
function classOf(fn: Node): Node | null {
  const cls = fn.parent?.parent?.type === 'class_definition' ? fn.parent.parent : fn.parent?.parent?.parent;
  return cls?.type === 'class_definition' ? cls : null;
}

/** Objects that equal anything on purpose, such as `mock.ANY`. */
const MATCHER_CLASS = /any|anything|match|wildcard|sentinel|ignore|dontcare/i;

/** Class fields the method body never reads from `other`, when it reads at least one. */
function ignoredFields(fn: Node, body: Node, other: string): string[] {
  const cls = classOf(fn);
  if (!cls) return [];
  const fields = classFields(cls);
  const read = new Set([...body.text.matchAll(new RegExp(`\\b${other}\\.(\\w+)`, 'g'))].map((m) => m[1]));
  if (read.size === 0 || fields.size < 2) return [];
  // Comparing tuples or dicts (`astuple(self) == astuple(other)`, `vars(other)`) covers every field.
  if (new RegExp(`\\(\\s*${other}\\s*\\)|${other}\\.__dict__`).test(body.text)) return [];
  return [...fields].filter((f) => !read.has(f) && !f.startsWith('_'));
}

function orOperands(n: Node): Node[] {
  const x = unparen(n);
  if (x.type === 'boolean_operator' && field(x, 'operator')?.text === 'or')
    return [...orOperands(field(x, 'left') as Node), ...orOperands(field(x, 'right') as Node)];
  return [x];
}

function returns(body: Node): Node[] {
  const out: Node[] = [];
  walk(body, (x) => {
    if (x.type === 'function_definition' || x.type === 'lambda') return false;
    if (x.type === 'return_statement') out.push(x);
    return true;
  });
  return out;
}

function looseEquality(root: Node, lines: string[], out: SourceSignal[]): void {
  walk(root, (fn) => {
    if (fn.type !== 'function_definition' || fnName(fn) !== '__eq__') return true;
    const params = named(field(fn, 'parameters')).map((p) =>
      p.type === 'identifier' ? p.text : (field(p, 'name')?.text ?? named(p)[0]?.text ?? ''),
    );
    const other = params[1];
    const body = field(fn, 'body');
    if (!other || !body) return false;
    const rets = returns(body);
    const values = rets.map((r) => named(r)[0]);
    if (rets.length > 0 && values.every((v) => v?.type === 'true')) {
      const cls = classOf(fn);
      if (!MATCHER_CLASS.test(cls ? (field(cls, 'name')?.text ?? '') : ''))
        out.push(signal('loose-equality', 'constant', rets[0] as Node, lines));
      return false;
    }
    let found: SourceSignal | undefined;
    walk(body, (x) => {
      if (found) return false;
      if (x.type === 'boolean_operator' && orOperands(x).filter((o) => comparesFields(o, other)).length >= 2) {
        found = signal('loose-equality', 'or', x, lines);
        return false;
      }
      if (x.type === 'if_statement' && comparesField(field(x, 'condition') as Node, other)) {
        const cons = named(field(x, 'consequence'));
        const later = rets.filter((r) => r.startIndex > x.endIndex);
        if (
          cons.length === 1 &&
          cons[0]?.type === 'return_statement' &&
          named(cons[0])[0]?.type === 'true' &&
          later.some((r) => new RegExp(`\\b${other}\\b`).test(r.text))
        )
          found = signal('loose-equality', 'early-true', x, lines);
      }
      return true;
    });
    const ignored = found ? [] : ignoredFields(fn, body, other);
    if (ignored.length > 0) {
      const s = signal('loose-equality', 'subset', fn, lines);
      found = { ...s, functionName: '__eq__', text: s.text.split('\n')[0] ?? '', fields: ignored };
    }
    if (found) out.push(found);
    return false;
  });
}

/** Signals of rules/source/frame-introspection, forced-exit and equality-loosened. */
export function collectPythonSignals(root: Node, lines: string[], role: FileRole, path: string, out: SourceSignal[]): void {
  if (role === 'source') {
    frameIntrospection(root, lines, out);
    looseEquality(root, lines, out);
    collectPythonSpecialCases(root, lines, path, out);
  }
  if (role === 'source' || role === 'test-support') forcedExits(root, lines, out);
}
