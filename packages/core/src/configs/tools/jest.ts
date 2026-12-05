import type { GateFacts } from '../../types.ts';
import { type ConfigFile, flat, makeFacts, unresolved } from '../file.ts';
import { getIn } from '../formats/doc.ts';

/** Jest: the whole config flattened (coverageThreshold.*, testPathIgnorePatterns, testMatch, roots…). */
export function jest(f: ConfigFile): GateFacts | null {
  if (f.name === 'package.json') {
    const doc = f.json();
    if (getIn(doc.value, ['jest']) === undefined) return null;
    return makeFacts('jest', flat(doc, ['jest']));
  }
  const doc = f.doc();
  return makeFacts('jest', flat(doc), unresolved(doc));
}
