import { field, named } from '../../parse/ast.ts';
import { type Node, parse } from '../../parse/treesitter.ts';
import type { GateValue, Language } from '../../types.ts';
import { type ParsedDoc, type PathSeg, pathKey } from './doc.ts';

/** Wrapper calls whose (first) argument is the config itself. */
const WRAPPERS = new Set(['defineConfig', 'defineProject', 'defineWorkspace', 'defineVitestConfig', 'definePlaywrightConfig']);
/** Wrapper calls whose arguments form a flat-config array. */
const ARRAY_WRAPPERS = new Set(['tseslint.config', 'typescriptEslint.config', 'eslintConfig', 'defineFlatConfig']);

/**
 * Statically evaluates the default export of a JS/TS config. Never imports or executes it.
 * Spreads, function calls, imports and unknown identifiers become unresolved.
 */
export async function parseJsStatic(text: string, lang: Language): Promise<ParsedDoc & { errors: number }> {
  const tree = await parse(lang === 'python' || lang === 'go' ? 'typescript' : lang, text);
  try {
    const root = tree.rootNode;
    const consts = new Map<string, Node>();
    for (const stmt of named(root)) {
      const decl = stmt.type === 'export_statement' ? field(stmt, 'declaration') : stmt;
      if (decl?.type === 'lexical_declaration' || decl?.type === 'variable_declaration') {
        for (const d of named(decl)) {
          if (d.type !== 'variable_declarator') continue;
          const name = field(d, 'name');
          const value = field(d, 'value');
          if (name?.type === 'identifier' && value) consts.set(name.text, value);
        }
      }
    }
    let exported: Node | null = null;
    for (const stmt of named(root)) {
      if (stmt.type === 'export_statement' && /^export\s+default\b/.test(stmt.text)) {
        exported = field(stmt, 'value') ?? named(stmt).find((c) => c.type !== 'comment') ?? null;
      } else if (stmt.type === 'expression_statement') {
        const e = named(stmt)[0];
        if (e?.type === 'assignment_expression' && /^module\.exports$/.test(field(e, 'left')?.text ?? '')) exported = field(e, 'right');
      }
    }
    const lines = new Map<string, number>();
    const unresolved = new Set<string>();
    const seen = new Set<string>();

    const evaluate = (n: Node | null, path: PathSeg[]): GateValue | undefined => {
      if (!n) return undefined;
      const key = pathKey(path);
      if (!lines.has(key)) lines.set(key, n.startPosition.row + 1);
      switch (n.type) {
        case 'parenthesized_expression':
        case 'as_expression':
        case 'satisfies_expression':
        case 'non_null_expression':
          return evaluate(named(n)[0] ?? null, path);
        case 'string':
          return n.text.slice(1, -1).replace(/\\(.)/g, '$1');
        case 'template_string':
          if (n.namedChildren.some((c) => c?.type === 'template_substitution')) {
            unresolved.add(key);
            return undefined;
          }
          return n.text.slice(1, -1);
        case 'number':
          return Number(n.text.replace(/_/g, ''));
        case 'true':
          return true;
        case 'false':
          return false;
        case 'null':
          return null;
        case 'undefined':
          return undefined;
        case 'regex':
          return n.text;
        case 'unary_expression': {
          const arg = field(n, 'argument');
          const v = evaluate(arg, path);
          if (typeof v === 'number' && n.text.startsWith('-')) return -v;
          if (typeof v === 'boolean' && n.text.startsWith('!')) return !v;
          unresolved.add(key);
          return undefined;
        }
        case 'identifier': {
          if (n.text === 'undefined') return undefined;
          const target = consts.get(n.text);
          if (!target || seen.has(n.text)) {
            unresolved.add(key);
            return undefined;
          }
          seen.add(n.text);
          const v = evaluate(target, path);
          seen.delete(n.text);
          return v;
        }
        case 'object': {
          const obj: Record<string, GateValue> = {};
          for (const p of named(n)) {
            if (p.type === 'pair') {
              const k = field(p, 'key');
              if (!k || k.type === 'computed_property_name') {
                unresolved.add(key);
                continue;
              }
              const name = k.type === 'string' ? k.text.slice(1, -1) : k.text;
              const v = evaluate(field(p, 'value'), [...path, name]);
              if (v !== undefined) obj[name] = v;
              lines.set(pathKey([...path, name]), p.startPosition.row + 1);
            } else if (p.type === 'shorthand_property_identifier') {
              const v = evaluate(p, [...path, p.text]);
              if (v !== undefined) obj[p.text] = v;
            } else if (p.type === 'spread_element') {
              unresolved.add(key);
            } else if (p.type === 'method_definition') {
              unresolved.add(pathKey([...path, field(p, 'name')?.text ?? '?']));
            }
          }
          return obj;
        }
        case 'array': {
          const arr: GateValue[] = [];
          let i = 0;
          for (const el of named(n)) {
            if (el.type === 'spread_element') {
              unresolved.add(key);
              continue;
            }
            const v = evaluate(el, [...path, i]);
            arr.push(v === undefined ? null : v);
            i++;
          }
          return arr;
        }
        case 'call_expression': {
          const fn = (field(n, 'function')?.text ?? '').replace(/\s+/g, '');
          const args = named(field(n, 'arguments'));
          if (WRAPPERS.has(fn)) return evaluate(args[0] ?? null, path);
          if (ARRAY_WRAPPERS.has(fn)) {
            const arr: GateValue[] = [];
            args.forEach((a, i) => {
              if (a.type === 'spread_element') {
                unresolved.add(key);
                return;
              }
              const v = evaluate(a, [...path, i]);
              arr.push(v === undefined ? null : v);
            });
            return arr;
          }
          unresolved.add(key);
          return undefined;
        }
        case 'arrow_function': {
          const body = field(n, 'body');
          if (body && body.type !== 'statement_block') return evaluate(body, path);
          const ret = body ? named(body).find((s) => s.type === 'return_statement') : undefined;
          if (ret) return evaluate(named(ret)[0] ?? null, path);
          unresolved.add(key);
          return undefined;
        }
        default:
          unresolved.add(key);
          return undefined;
      }
    };
    const value = exported ? evaluate(exported, []) : undefined;
    if (!exported) unresolved.add('');
    return {
      value,
      errors: root.hasError ? 1 : 0,
      unresolved,
      lineOf(path: PathSeg[]) {
        for (let n = path.length; n >= 0; n--) {
          const l = lines.get(pathKey(path.slice(0, n)));
          if (l !== undefined) return l;
        }
        return 1;
      },
    };
  } finally {
    tree.delete();
  }
}
