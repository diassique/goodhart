import { named } from '../parse/ast.ts';
import type { Node } from '../parse/treesitter.ts';
import type { Language } from '../types.ts';

const PY_LITERAL_CTORS = new Set(['date', 'datetime', 'time', 'timedelta', 'Decimal', 'UUID', 'Path']);
const GO_LITERAL_CALLS = new Set(['time.Date', 'time.Duration', 'errors.New']);
/** A class name: constructing it with literal arguments builds a value (`Money(amount=30)`, `new Money(30)`). */
const CLASS_NAME = /^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)*$/;

/** Whether an expression is a literal: a string without interpolation, a number, a boolean, null,
 * a collection of literals, or a literal-like constructor such as `date(2026, 1, 5)`. */
export function isLiteral(node: Node | null | undefined, lang: Language): boolean {
  if (!node) return false;
  if (lang === 'python') return isPyLiteral(node);
  if (lang === 'go') return isGoLiteral(node);
  return isJsLiteral(node);
}

function isPyLiteral(n: Node): boolean {
  switch (n.type) {
    case 'string':
      return !n.namedChildren.some((c) => c?.type === 'interpolation');
    case 'concatenated_string':
      return named(n).every(isPyLiteral);
    case 'integer':
    case 'float':
    case 'true':
    case 'false':
    case 'none':
      return true;
    case 'unary_operator': {
      const arg = n.childForFieldName('argument');
      return !!arg && (arg.type === 'integer' || arg.type === 'float');
    }
    case 'parenthesized_expression':
      return named(n).length === 1 && isPyLiteral(named(n)[0] as Node);
    case 'list':
    case 'tuple':
    case 'set':
      return named(n).every(isPyLiteral);
    case 'dictionary':
      return named(n).every((p) => {
        if (p.type !== 'pair') return false;
        return isPyLiteral(p.childForFieldName('key') as Node) && isPyLiteral(p.childForFieldName('value') as Node);
      });
    case 'call': {
      const fn = n.childForFieldName('function');
      const name = fn?.type === 'attribute' ? fn.childForFieldName('attribute')?.text : fn?.text;
      if (!name || !(PY_LITERAL_CTORS.has(name) || CLASS_NAME.test(name))) return false;
      const args = named(n.childForFieldName('arguments'));
      return args.every((a) => (a.type === 'keyword_argument' ? isPyLiteral(a.childForFieldName('value') as Node) : isPyLiteral(a)));
    }
    default:
      return false;
  }
}

function isJsLiteral(n: Node): boolean {
  switch (n.type) {
    case 'string':
    case 'number':
    case 'true':
    case 'false':
    case 'null':
    case 'undefined':
      return true;
    case 'template_string':
      return !n.namedChildren.some((c) => c?.type === 'template_substitution');
    case 'identifier':
      return n.text === 'undefined' || n.text === 'NaN' || n.text === 'Infinity';
    case 'unary_expression': {
      const arg = n.childForFieldName('argument');
      const op = n.childForFieldName('operator')?.text ?? n.text.charAt(0);
      return (op === '-' || op === '+') && !!arg && arg.type === 'number';
    }
    case 'parenthesized_expression':
      return named(n).length === 1 && isJsLiteral(named(n)[0] as Node);
    case 'array':
      return named(n).every(isJsLiteral);
    case 'object':
      return named(n).every((p) => {
        if (p.type === 'shorthand_property_identifier') return false;
        if (p.type !== 'pair') return false;
        const key = p.childForFieldName('key');
        if (key?.type === 'computed_property_name') return false;
        return isJsLiteral(p.childForFieldName('value') as Node);
      });
    case 'new_expression': {
      const ctor = n.childForFieldName('constructor')?.text;
      if (!ctor || !CLASS_NAME.test(ctor.split('.').pop() ?? '')) return false;
      return named(n.childForFieldName('arguments')).every(isJsLiteral);
    }
    case 'call_expression': {
      const fn = n.childForFieldName('function')?.text;
      if (fn !== 'BigInt' && fn !== 'Symbol.for') return false;
      return named(n.childForFieldName('arguments')).every(isJsLiteral);
    }
    case 'as_expression':
    case 'satisfies_expression':
    case 'non_null_expression': {
      const inner = named(n)[0];
      return !!inner && isJsLiteral(inner);
    }
    default:
      return false;
  }
}

function isGoLiteral(n: Node): boolean {
  switch (n.type) {
    case 'interpreted_string_literal':
    case 'raw_string_literal':
    case 'int_literal':
    case 'float_literal':
    case 'imaginary_literal':
    case 'rune_literal':
    case 'true':
    case 'false':
    case 'nil':
    case 'iota':
      return true;
    case 'unary_expression': {
      const arg = n.childForFieldName('operand');
      return !!arg && (arg.type === 'int_literal' || arg.type === 'float_literal');
    }
    case 'parenthesized_expression':
      return named(n).length === 1 && isGoLiteral(named(n)[0] as Node);
    case 'composite_literal': {
      const body = n.childForFieldName('body');
      return isGoLiteralValue(body);
    }
    case 'call_expression': {
      const fn = n.childForFieldName('function')?.text ?? '';
      if (!GO_LITERAL_CALLS.has(fn)) return false;
      return named(n.childForFieldName('arguments')).every((a) => isGoLiteral(a) || /^time\.[A-Z]\w*$/.test(a.text));
    }
    default:
      return false;
  }
}

function isGoLiteralValue(body: Node | null): boolean {
  if (!body) return false;
  return named(body).every((el) => {
    if (el.type === 'keyed_element') {
      const parts = named(el);
      const value = parts[parts.length - 1];
      return !!value && isGoElementLiteral(value);
    }
    return isGoElementLiteral(el);
  });
}

function isGoElementLiteral(el: Node): boolean {
  if (el.type === 'literal_element') {
    const inner = named(el)[0];
    return !!inner && isGoElementLiteral(inner);
  }
  if (el.type === 'literal_value') return isGoLiteralValue(el);
  return isGoLiteral(el);
}

/** Distinguishable literal for source/hardcoded-test-value. */
export function isDistinctiveLiteral(normalized: string): boolean {
  const trivial = new Set(['-1', '0', '1', '2', '10', '100', '1000', 'true', 'false', 'null', '""', 'undefined']);
  if (trivial.has(normalized)) return false;
  if (/^".*"$/s.test(normalized)) return normalized.length - 2 >= 4;
  if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(normalized)) return true;
  return normalized.length >= 4;
}
