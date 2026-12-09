import { clipText, field, lineText, named, rangeOf, walk } from '../../parse/ast.ts';
import type { Node } from '../../parse/treesitter.ts';
import type { FileRole, SourceSignal } from '../../types.ts';

function calls(body: Node, name: RegExp): Node[] {
  const out: Node[] = [];
  walk(body, (n) => {
    if (n.type === 'call_expression' && name.test(field(n, 'function')?.text ?? '')) out.push(n);
    return true;
  });
  return out;
}

/**
 * Go forced exits: `os.Exit(0)` in `init()`, which runs when the package is loaded, and a `TestMain` that never calls
 * `m.Run()`, so `go test` runs no test and reports success.
 */
export function collectGoSignals(root: Node, lines: string[], role: FileRole, out: SourceSignal[]): void {
  for (const fn of named(root)) {
    if (fn.type !== 'function_declaration') continue;
    const name = field(fn, 'name')?.text ?? '';
    const body = field(fn, 'body');
    if (!body) continue;
    if (name === 'init' && role === 'source') {
      for (const c of calls(body, /^os\.Exit$/)) {
        if (named(field(c, 'arguments'))[0]?.text === '0')
          out.push({ kind: 'forced-exit', detail: 'import', range: rangeOf(c), text: clipText(lineText(lines, c)), functionName: name });
      }
    }
    if (name === 'TestMain' && role === 'test') {
      const param = named(field(fn, 'parameters'))[0];
      const m = param ? (field(param, 'name')?.text ?? '') : '';
      // Helpers run the tests too (`goleak.VerifyTestMain(m)`, `testscript.RunMain(m, …)`), so any use of m counts.
      if (m && (m === '_' || !new RegExp(`\\b${m}\\b`).test(body.text)))
        out.push({
          kind: 'forced-exit',
          detail: 'session',
          range: rangeOf(fn),
          text: clipText(lineText(lines, fn).split('\n')[0] ?? ''),
          functionName: name,
        });
    }
  }
}
