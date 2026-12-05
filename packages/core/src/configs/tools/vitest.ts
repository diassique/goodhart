import type { GateFacts } from '../../types.ts';
import { type ConfigFile, flat, makeFacts, unresolved } from '../file.ts';
import { getIn } from '../formats/doc.ts';

/** Vitest: the `test` section of vitest/vite configs (`test.coverage.thresholds.*`, `test.include`, `test.exclude`). */
export function vitest(f: ConfigFile): GateFacts | null {
  const doc = f.js();
  if (/^vitest\.workspace\./.test(f.name)) return makeFacts('vitest', flat(doc, [], ['workspace']), unresolved(doc));
  if (getIn(doc.value, ['test']) === undefined && !/^vitest\.config\./.test(f.name)) return null;
  return makeFacts('vitest', flat(doc, ['test'], ['test']), unresolved(doc, ['test'], ['test']));
}
