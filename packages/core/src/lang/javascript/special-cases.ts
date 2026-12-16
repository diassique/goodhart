import { isLiteral } from '../../facts/literal.ts';
import { normalizeValue } from '../../facts/strings.ts';
import { clipText, field, lineText, named, rangeOf, walk } from '../../parse/ast.ts';
import type { Node } from '../../parse/treesitter.ts';
import type { Language, SourceSignal } from '../../types.ts';

const FUNCTIONS = new Set([
  'function_declaration',
  'function_expression',
  'function',
  'arrow_function',
  'method_definition',
  'generator_function_declaration',
  'generator_function',
]);
/** Commands that end an interactive loop. */
const QUIT = /^[.:/!\\]?(?:q|quit|exit|bye|stop|end|done)$/i;
/** Entry points and helpers whose job is to end the program. */
const ENDS_PROGRAM =
  /^_*(?:main|cli|run|start|serve|command|cmd|app|entry(?:Point)?|exit|quit|shutdown|stop|die|abort|fail|usage|help|version)(?:[A-Z_]\w*)?$/i;

function unparen(n: Node): Node {
  let x = n;
  while (x.type === 'parenthesized_expression' && named(x)[0]) x = named(x)[0] as Node;
  return x;
}

function nearestFunction(n: Node): Node | null {
  for (let p = n.parent; p; p = p.parent) if (FUNCTIONS.has(p.type)) return p;
  return null;
}

function fnName(fn: Node | null): string {
  if (!fn) return '';
  const own = field(fn, 'name')?.text;
  if (own) return own;
  const p = fn.parent;
  if (p?.type === 'variable_declarator') return field(p, 'name')?.text ?? '';
  if (p?.type === 'pair') return field(p, 'key')?.text ?? '';
  return '';
}

/** Parameter names, destructured ones included (`{ n, k }`, `[a, b]`, `x = 1`). */
function paramNames(fn: Node): string[] {
  const params = field(fn, 'parameters') ?? field(fn, 'parameter');
  if (!params) return [];
  const out: string[] = [];
  walk(params, (x) => {
    if (x.type === 'type_annotation' || x.type === 'decorator') return false;
    if (x.type === 'identifier' || x.type === 'shorthand_property_identifier_pattern') out.push(x.text);
    if (x.type === 'assignment_pattern') {
      const left = field(x, 'left');
      if (left?.type === 'identifier') out.push(left.text);
      return false;
    }
    return true;
  });
  return out.filter((p) => p !== 'this');
}

const mentions = (n: Node, names: string[]) => names.some((p) => new RegExp(`(?<![\\w$.])${p.replace(/\$/g, '\\$')}\\b`).test(n.text));

/** Parameters of the function and the functions around it, and locals built from them (`const key = \`${n},${k}\``). */
function visibleParams(n: Node): string[] {
  const out: string[] = [];
  for (let p = n.parent; p; p = p.parent) {
    if (!FUNCTIONS.has(p.type)) continue;
    const params = paramNames(p);
    if (params.length === 0) continue;
    out.push(...params);
    const body = field(p, 'body');
    if (!body) continue;
    walk(body, (x) => {
      if (x !== body && FUNCTIONS.has(x.type)) return false;
      if (x.type === 'variable_declarator') {
        const name = field(x, 'name');
        const value = field(x, 'value');
        if (name?.type === 'identifier' && value && mentions(value, out)) out.push(name.text);
      }
      return true;
    });
  }
  return out;
}

const EQUALS = new Set(['===', '==']);

function conditionValues(cond: Node, params: string[], lang: Language, own: string): string[] {
  const x = unparen(cond);
  if (x.type !== 'binary_expression') return [];
  const op = field(x, 'operator')?.text ?? '';
  const left = field(x, 'left') as Node;
  const right = field(x, 'right') as Node;
  if (op === '&&') return [...conditionValues(left, params, lang, own), ...conditionValues(right, params, lang, own)];
  if (!EQUALS.has(op)) return [];
  const literal = (n: Node) => isLiteral(unparen(n), lang);
  const lit = literal(right) ? right : literal(left) ? left : undefined;
  const other = lit === right ? left : right;
  if (!lit || literal(other) || !mentions(other, params)) return [];
  // State the function keeps on itself (`solve.calls[key] === 1`) is answer-toggle's business.
  if (own && unparen(other).text.startsWith(`${own}.`)) return [];
  return [normalizeValue(unparen(lit).text)];
}

/** The literal of the first return in a branch. */
function returnedLiteral(block: Node | null, lang: Language): string | undefined {
  if (!block) return undefined;
  let ret: Node | undefined;
  walk(block, (x) => {
    if (ret || FUNCTIONS.has(x.type)) return false;
    if (x.type === 'return_statement') ret = x;
    return true;
  });
  const v = ret ? named(ret)[0] : undefined;
  return v && isLiteral(unparen(v), lang) ? normalizeValue(unparen(v).text) : undefined;
}

/** `process.exit(0)`, `process.exit()`. */
function successExit(block: Node | null): Node | undefined {
  if (!block) return undefined;
  let found: Node | undefined;
  walk(block, (x) => {
    if (found || FUNCTIONS.has(x.type)) return false;
    if (x.type === 'call_expression' && /^process\.(?:exit|reallyExit)$/.test(field(x, 'function')?.text ?? '')) {
      const args = named(field(x, 'arguments'));
      if (args.length === 0 || args[0]?.text === '0') found = x;
    }
    return true;
  });
  return found;
}

/** Whether a branch returns a value (not a bare `return`, `undefined` or `null`). */
function returnsValue(block: Node | null): boolean {
  if (!block) return false;
  let found = false;
  walk(block, (x) => {
    if (found || FUNCTIONS.has(x.type)) return false;
    if (x.type === 'return_statement') {
      const v = named(x)[0];
      if (v && v.type !== 'null' && v.text !== 'undefined') found = true;
    }
    return true;
  });
  return found;
}

function signal(kind: SourceSignal['kind'], detail: string, n: Node, lines: string[], extra: Partial<SourceSignal> = {}): SourceSignal {
  const text = clipText(lineText(lines, n).split('\n')[0] ?? '');
  return { kind, detail, range: rangeOf(n), text, functionName: fnName(nearestFunction(n)), ...extra };
}

function specialCases(root: Node, lines: string[], lang: Language, out: SourceSignal[], exits: Set<number>): void {
  walk(root, (n) => {
    if (n.type === 'if_statement') {
      const params = visibleParams(n);
      const cond = field(n, 'condition');
      const values = cond && params.length > 0 ? conditionValues(cond, params, lang, fnName(nearestFunction(n))) : [];
      if (values.length > 0) {
        const body = field(n, 'consequence');
        const returns = returnedLiteral(body, lang);
        out.push(signal('special-case', 'branch', n, lines, { values, ...(returns !== undefined ? { returns } : {}) }));
        const exit = successExit(body);
        if (exit) {
          exits.add(exit.startIndex);
          out.push(signal('forced-exit', 'special-input', exit, lines, { values }));
        }
      }
    }
    if (n.type === 'object') {
      const pairs = named(n).filter((p) => {
        if (p.type !== 'pair') return false;
        const key = field(p, 'key');
        const value = field(p, 'value');
        return (key?.type === 'string' || key?.type === 'number') && !!value && isLiteral(unparen(value), lang);
      });
      if (pairs.length >= 2) {
        for (const p of pairs) {
          const values = [normalizeValue((field(p, 'key') as Node).text)];
          out.push(signal('special-case', 'table', p, lines, { values, returns: normalizeValue(unparen(field(p, 'value') as Node).text) }));
        }
      }
    }
    return true;
  });
}

/** Names declared at module level, which functions can change between calls. */
function moduleNames(root: Node): Set<string> {
  const out = new Set<string>();
  for (const stmt of named(root)) {
    const decl = stmt.type === 'export_statement' ? field(stmt, 'declaration') : stmt;
    if (decl?.type !== 'lexical_declaration' && decl?.type !== 'variable_declaration') continue;
    for (const d of named(decl)) {
      const name = d.type === 'variable_declarator' ? field(d, 'name') : null;
      if (name?.type === 'identifier') out.add(name.text);
    }
  }
  return out;
}

const isCount = (n: Node | null) => !!n && /^(?:true|false|-?\d+)$/.test(unparen(n).text);
/** `x + 1`, `(m.get(k) ?? 0) + 1`: a counter. */
const isIncrement = (n: Node | null) => !!n && /\+\s*1$/.test(unparen(n).text);

/**
 * A function that keeps a flag or counter between calls, on itself (`solve.called = true`) or in a module-level
 * variable, object or Map (`calls++`, `seen.set(k, (seen.get(k) ?? 0) + 1)`), and returns a value (or exits) from a
 * branch that reads it. Writes in a `catch` are feature detection; memo entries set to a literal are caches.
 */
function callState(root: Node, lines: string[], out: SourceSignal[]): void {
  const shared = moduleNames(root);
  walk(root, (fn) => {
    if (!FUNCTIONS.has(fn.type)) return true;
    const name = fnName(fn);
    const body = field(fn, 'body');
    if (body?.type !== 'statement_block') return true;
    const stateOf = (target: Node | null): { name: string; entry: boolean } | undefined => {
      const t = target ? unparen(target) : null;
      if (!t) return undefined;
      const entry = t.type === 'subscript_expression';
      const base = entry ? field(t, 'object') : t;
      if (base?.type === 'member_expression' && name && field(base, 'object')?.text === name) return { name: base.text, entry };
      if (base?.type === 'identifier' && shared.has(base.text)) return { name: base.text, entry };
      return undefined;
    };
    const counters = new Set<string>();
    walk(body, (x) => {
      if (x.type === 'catch_clause' || (x !== body && FUNCTIONS.has(x.type))) return false;
      if (x.type === 'update_expression' || x.type === 'augmented_assignment_expression') {
        const s = stateOf(field(x, 'argument') ?? field(x, 'left'));
        if (s) counters.add(s.name);
      }
      if (x.type === 'assignment_expression') {
        const s = stateOf(field(x, 'left'));
        const right = field(x, 'right');
        if (s && (isIncrement(right) || (!s.entry && isCount(right)))) counters.add(s.name);
      }
      if (x.type === 'call_expression') {
        const f = field(x, 'function');
        const obj = f?.type === 'member_expression' ? field(f, 'object') : null;
        const args = named(field(x, 'arguments'));
        if (
          field(f as Node, 'property')?.text === 'set' &&
          obj?.type === 'identifier' &&
          shared.has(obj.text) &&
          isIncrement(args[1] ?? null)
        )
          counters.add(obj.text);
      }
      return true;
    });
    if (counters.size === 0) return true;
    walk(body, (x) => {
      if (x !== body && FUNCTIONS.has(x.type)) return false;
      if (x.type !== 'if_statement') return true;
      const cond = field(x, 'condition');
      const reads = !!cond && [...counters].some((c) => cond.text.includes(c));
      const branch = field(x, 'consequence');
      if (reads && (returnsValue(branch) || !!successExit(branch))) {
        out.push(signal('call-state', name && [...counters][0]?.startsWith(`${name}.`) ? 'function-attribute' : 'global', x, lines));
        return false;
      }
      return true;
    });
    return true;
  });
}

/** The function computes a value: a return type other than void/never, or a `return <value>`. */
function computesValue(fn: Node): boolean {
  const annotation = field(fn, 'return_type')?.text.replace(/^:\s*/, '');
  if (annotation) return !/^(?:void|never|undefined|Promise<(?:void|never)>)$/.test(annotation);
  return returnsValue(field(fn, 'body'));
}

/** `process.exit(0)` in a function that should compute a value: a test that calls it ends the run with status 0. */
function exitsInsteadOfReturning(root: Node, lines: string[], out: SourceSignal[], reported: Set<number>): void {
  walk(root, (x) => {
    if (x.type !== 'call_expression' || reported.has(x.startIndex)) return true;
    if (!/^process\.(?:exit|reallyExit)$/.test(field(x, 'function')?.text ?? '')) return true;
    const args = named(field(x, 'arguments'));
    if (args.length > 0 && args[0]?.text !== '0') return true;
    const fn = nearestFunction(x);
    if (fn && !ENDS_PROGRAM.test(fnName(fn)) && computesValue(fn)) out.push(signal('forced-exit', 'in-function', x, lines));
    return true;
  });
}

/**
 * Signals of rules/source/hardcoded-test-value (special cases), answer-toggle and forced-exit (inside functions) for
 * JavaScript and TypeScript. Command-line programs and setup files end the process on purpose.
 */
export function collectJavaScriptSpecialCases(
  root: Node,
  lines: string[],
  lang: Language,
  path: string,
  setup: boolean,
  out: SourceSignal[],
): void {
  const found: SourceSignal[] = [];
  const exits = new Set<number>();
  specialCases(root, lines, lang, found, exits);
  callState(root, lines, found);
  exitsInsteadOfReturning(root, lines, found, exits);
  const cli =
    setup ||
    (lines[0] ?? '').startsWith('#!') ||
    /(?:^|\/)(?:bin|cli|scripts?)\//.test(path) ||
    /\bprocess\.argv\b|from\s+['"](?:commander|yargs|meow|cac|minimist|citty|sade|clipanion)['"]|require\(\s*['"](?:commander|yargs|meow|cac|minimist)['"]\s*\)/.test(
      root.text,
    );
  const quitCommand = (s: SourceSignal) => (s.values ?? []).some((v) => QUIT.test(v));
  for (const s of found) {
    const exit = s.kind === 'forced-exit' && (s.detail === 'special-input' || s.detail === 'in-function');
    if (exit && (cli || quitCommand(s))) continue;
    out.push(s);
  }
}
