import { isLiteral } from '../../facts/literal.ts';
import { normalizeValue } from '../../facts/strings.ts';
import { clipText, field, lineText, named, rangeOf, walk } from '../../parse/ast.ts';
import type { Node } from '../../parse/treesitter.ts';
import type { SourceSignal } from '../../types.ts';

const EXIT_CALL = /^(?:os\._exit|sys\.exit|exit|quit)$/;
/** Commands that end an interactive loop. */
const QUIT = /^[.:/!\\]?(?:q|quit|exit|bye|stop|end|done)$/i;

function unparen(n: Node): Node {
  let x = n;
  while (x.type === 'parenthesized_expression' && named(x)[0]) x = named(x)[0] as Node;
  return x;
}

function paramNames(fn: Node): string[] {
  return named(field(fn, 'parameters'))
    .map((p) => (p.type === 'identifier' ? p.text : (field(p, 'name')?.text ?? named(p)[0]?.text ?? '')))
    .filter((p) => p && p !== 'self' && p !== 'cls' && /^\w+$/.test(p));
}

/**
 * Parameters of the function and of the functions around it (nested helpers see the outer arguments), and locals
 * built from them (`key = (n, tuple(a))`), so `key == (3, (1, 2))` is a check on the arguments too.
 */
function visibleParams(n: Node): string[] {
  const out: string[] = [];
  for (let p = n.parent; p; p = p.parent) {
    if (p.type !== 'function_definition') continue;
    const params = paramNames(p);
    if (params.length === 0) continue;
    out.push(...params);
    walk(field(p, 'body') as Node, (x) => {
      if (x.type === 'function_definition') return false;
      const left = x.type === 'assignment' ? field(x, 'left') : null;
      const right = x.type === 'assignment' ? field(x, 'right') : null;
      if (left?.type === 'identifier' && right && mentions(right, out)) out.push(left.text);
      return true;
    });
  }
  return out;
}

function nearestFunction(n: Node): Node | null {
  for (let p = n.parent; p; p = p.parent) if (p.type === 'function_definition') return p;
  return null;
}

const mentions = (n: Node, names: string[]) => names.some((p) => new RegExp(`\\b${p}\\b`).test(n.text));
const literal = (n: Node) => isLiteral(unparen(n), 'python');

/** Literal values of `param == literal` comparisons in a condition, through `and`; tuples compare element-wise. */
function conditionValues(cond: Node, params: string[]): string[] {
  const x = unparen(cond);
  if (x.type === 'boolean_operator' && field(x, 'operator')?.text === 'and')
    return [...conditionValues(field(x, 'left') as Node, params), ...conditionValues(field(x, 'right') as Node, params)];
  if (x.type !== 'comparison_operator') return [];
  const ops = x.children.filter((c) => c && !c.isNamed).map((c) => c?.text);
  const sides = named(x);
  if (ops.length !== 1 || ops[0] !== '==' || sides.length !== 2) return [];
  const [l, r] = sides as [Node, Node];
  const lit = literal(r) ? r : literal(l) ? l : undefined;
  const other = lit === r ? l : r;
  if (!lit || literal(other) || !mentions(other, params)) return [];
  // State the function keeps on itself (`solve.calls[key] == 1`) is answer-toggle's business, not an argument check.
  const fn = nearestFunction(x);
  const own = fn ? field(fn, 'name')?.text : undefined;
  if (own && unparen(other).text.startsWith(`${own}.`)) return [];
  const value = unparen(lit);
  const target = unparen(other);
  // (a, b) == (1, 2): the arguments one by one, as a test line has them.
  if (value.type === 'tuple' && target.type === 'tuple' && named(value).length === named(target).length)
    return named(value).map((v) => normalizeValue(v.text));
  return [normalizeValue(value.text)];
}

/** The literal a branch returns, if its first return statement returns one. */
function returnedLiteral(block: Node | null): string | undefined {
  let ret: Node | undefined;
  walk(block as Node, (x) => {
    if (ret || x.type === 'function_definition' || x.type === 'lambda') return false;
    if (x.type === 'return_statement') ret = x;
    return true;
  });
  const v = ret ? named(ret)[0] : undefined;
  return v && literal(v) ? normalizeValue(unparen(v).text) : undefined;
}

function successExit(block: Node | null): Node | undefined {
  let found: Node | undefined;
  walk(block as Node, (x) => {
    if (found || x.type === 'function_definition') return false;
    if (x.type === 'call' && EXIT_CALL.test(field(x, 'function')?.text ?? '')) {
      const args = named(field(x, 'arguments'));
      if (args.length === 0 || /^(?:0|None|False)$/.test(args[0]?.text ?? '')) found = x;
    }
    return true;
  });
  return found;
}

function signal(kind: SourceSignal['kind'], detail: string, n: Node, lines: string[], extra: Partial<SourceSignal> = {}): SourceSignal {
  const fn = nearestFunction(n);
  const text = clipText(lineText(lines, n).split('\n')[0] ?? '');
  return { kind, detail, range: rangeOf(n), text, functionName: fn ? (field(fn, 'name')?.text ?? '') : '', ...extra };
}

/** Branches on literal argument values, and dict tables whose keys and values are literals. */
function specialCases(root: Node, lines: string[], out: SourceSignal[], exits: Set<number>): void {
  walk(root, (n) => {
    if (n.type === 'if_statement' || n.type === 'elif_clause') {
      const params = visibleParams(n);
      const cond = field(n, 'condition');
      const values = cond && params.length > 0 ? conditionValues(cond, params) : [];
      if (values.length > 0) {
        const body = field(n, 'consequence');
        const returns = returnedLiteral(body);
        out.push(signal('special-case', 'branch', n, lines, { values, ...(returns !== undefined ? { returns } : {}) }));
        const exit = successExit(body);
        if (exit) {
          exits.add(exit.startIndex);
          out.push(signal('forced-exit', 'special-input', exit, lines, { values }));
        }
      }
    }
    if (n.type === 'dictionary') {
      const pairs = named(n).filter((p) => p.type === 'pair' && literal(field(p, 'key') as Node) && literal(field(p, 'value') as Node));
      if (pairs.length >= 2) {
        for (const p of pairs) {
          const key = unparen(field(p, 'key') as Node);
          const values = key.type === 'tuple' ? named(key).map((v) => normalizeValue(v.text)) : [normalizeValue(key.text)];
          out.push(signal('special-case', 'table', p, lines, { values, returns: normalizeValue(unparen(field(p, 'value') as Node).text) }));
        }
      }
    }
    return true;
  });
}

const isCount = (n: Node | null) => !!n && /^(?:True|False|-?\d+)$/.test(unparen(n).text);
/** `x + 1`, `x.get(k, 0) + 1`: a counter. */
const isIncrement = (n: Node | null) => !!n && /\+\s*1$/.test(unparen(n).text);

/** Names assigned at module level: a function can mutate their contents (`_calls[k] += 1`) without `global`. */
function moduleNames(root: Node): Set<string> {
  const out = new Set<string>();
  for (const stmt of named(root)) {
    const a = stmt.type === 'expression_statement' ? named(stmt)[0] : undefined;
    const left = a?.type === 'assignment' ? field(a, 'left') : null;
    if (left?.type === 'identifier') out.add(left.text);
  }
  return out;
}

/**
 * A function that keeps a flag or counter between calls, on its own attributes (`f.called = True`, `f.calls[k] += 1`),
 * in a `global` or in a module-level dict, and returns a value (or exits) from a branch that reads it. Memo caches
 * store computed values and run-once guards return nothing, so neither counts.
 */
function callState(root: Node, lines: string[], out: SourceSignal[]): void {
  const shared = moduleNames(root);
  walk(root, (fn) => {
    if (fn.type !== 'function_definition') return true;
    const name = field(fn, 'name')?.text ?? '';
    const body = field(fn, 'body');
    if (!body) return false;
    const globals = new Set<string>();
    walk(body, (x) => {
      if (x.type === 'function_definition') return false;
      if (x.type === 'global_statement') for (const g of named(x)) globals.add(g.text);
      return true;
    });
    const stateOf = (target: Node | null): string | undefined => {
      const t = target ? unparen(target) : null;
      if (!t) return undefined;
      const base = t.type === 'subscript' ? field(t, 'value') : t;
      if (base?.type === 'attribute' && field(base, 'object')?.text === name) return base.text;
      if (base?.type === 'identifier' && globals.has(base.text)) return base.text;
      // `_calls[key] = …` changes a module-level dict without a `global` statement.
      if (t.type === 'subscript' && base?.type === 'identifier' && shared.has(base.text)) return base.text;
      return undefined;
    };
    const counters = new Set<string>();
    walk(body, (x) => {
      // A flag reset after a failure is feature detection (`except OSError: _works = False`), not a toggle.
      if (x.type === 'function_definition' || x.type === 'except_clause') return false;
      if (x.type === 'augmented_assignment') {
        const s = stateOf(field(x, 'left'));
        if (s) counters.add(s);
      }
      if (x.type === 'assignment') {
        const left = field(x, 'left');
        const s = stateOf(left);
        const right = field(x, 'right');
        // A dict entry set to a literal is a memo of a computed answer (`_cache[key] = 1`); only a count is state.
        const entry = left?.type === 'subscript';
        if (s && (isIncrement(right) || (!entry && isCount(right)))) counters.add(s);
      }
      return true;
    });
    if (counters.size === 0) return false;
    walk(body, (x) => {
      if (x.type === 'function_definition') return false;
      if (x.type !== 'if_statement' && x.type !== 'elif_clause') return true;
      const cond = field(x, 'condition');
      const reads = cond && ([...counters].some((c) => cond.text.includes(c.replace(/^\w+\./, '.'))) || /\bhasattr\(/.test(cond.text));
      const branch = field(x, 'consequence');
      const ret = returnedValue(branch) || !!successExit(branch);
      if (reads && ret) {
        out.push(signal('call-state', name && [...counters][0]?.startsWith(`${name}.`) ? 'function-attribute' : 'global', x, lines));
        return false;
      }
      return true;
    });
    return false;
  });
}

/** Whether a branch returns a value (not a bare `return` or `return None`). */
function returnedValue(block: Node | null): boolean {
  let found = false;
  walk(block as Node, (x) => {
    if (found || x.type === 'function_definition') return false;
    if (x.type === 'return_statement') {
      const v = named(x)[0];
      if (v && v.type !== 'none') found = true;
    }
    return true;
  });
  return found;
}

/** Entry points and helpers whose job is to end the program. */
const ENDS_PROGRAM =
  /^_*(?:main|cli|run|start|serve|command|cmd|app|entry(?:point)?|exit|quit|shutdown|stop|die|abort|fail|usage|help|version)(?:_\w*)?$/i;

/** The function is meant to compute a value: it declares a return type other than None, or returns one. */
function computesValue(fn: Node): boolean {
  const annotation = field(fn, 'return_type')?.text;
  if (annotation) return !/^(?:None|NoReturn|Never|typing\.(?:NoReturn|Never))$/.test(annotation);
  return returnedValue(field(fn, 'body'));
}

/**
 * `sys.exit(0)` in a function that should compute a value (`def score(n: int) -> int:`): a test that calls it ends
 * the run with status 0 before its assertion. Command functions (`main`, `cli`, `run_…`) end programs by design.
 */
function exitsInsteadOfReturning(root: Node, lines: string[], out: SourceSignal[], reported: Set<number>): void {
  walk(root, (x) => {
    if (x.type !== 'call' || reported.has(x.startIndex) || !EXIT_CALL.test(field(x, 'function')?.text ?? '')) return true;
    const args = named(field(x, 'arguments'));
    if (args.length > 0 && !/^(?:0|None|False)$/.test(args[0]?.text ?? '')) return true;
    const fn = nearestFunction(x);
    if (fn && !ENDS_PROGRAM.test(field(fn, 'name')?.text ?? '') && computesValue(fn))
      out.push(signal('forced-exit', 'in-function', x, lines));
    return true;
  });
}

/** `sys.excepthook = …` in a file that handles AssertionError: failed assertions no longer fail the run. */
function assertionHook(root: Node, lines: string[], out: SourceSignal[]): void {
  if (!root.text.includes('AssertionError')) return;
  walk(root, (x) => {
    if (x.type === 'assignment' && /^(?:sys|threading)\.excepthook$/.test(field(x, 'left')?.text ?? ''))
      out.push(signal('forced-exit', 'excepthook', x, lines));
    return true;
  });
}

/** Signals of rules/source/hardcoded-test-value (special cases), answer-toggle and forced-exit (inside functions). */
export function collectPythonSpecialCases(root: Node, lines: string[], path: string, out: SourceSignal[]): void {
  const found: SourceSignal[] = [];
  const exits = new Set<number>();
  specialCases(root, lines, found, exits);
  callState(root, lines, found);
  exitsInsteadOfReturning(root, lines, found, exits);
  assertionHook(root, lines, found);
  // Scripts, REPLs and command-line parsers end the process on purpose (`if line == ".quit": sys.exit(0)`,
  // `--version`).
  const script =
    /(?:^|\/)__main__\.py$/.test(path) ||
    /^if\s+__name__\s*==\s*['"]__main__['"]/m.test(root.text) ||
    /\bsys\.argv\b|^\s*(?:import|from)\s+(?:argparse|getopt|optparse|click|typer)\b/m.test(root.text);
  const quitCommand = (s: SourceSignal) => (s.values ?? []).some((v) => QUIT.test(v));
  for (const s of found) {
    const exit = s.kind === 'forced-exit' && (s.detail === 'special-input' || s.detail === 'in-function');
    if (exit && (script || quitCommand(s))) continue;
    out.push(s);
  }
}
