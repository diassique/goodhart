import type { GateFacts } from '../../types.ts';
import { type ConfigFile, flat, makeFacts, set } from '../file.ts';
import { getIn } from '../formats/doc.ts';

/** Pyright / basedpyright: `typeCheckingMode`, `report*`, `exclude`, `ignore`, `strict`. */
export function pyright(f: ConfigFile): GateFacts | null {
  if (f.name === 'pyproject.toml') {
    const doc = f.toml();
    for (const variant of ['pyright', 'basedpyright']) {
      if (getIn(doc.value, ['tool', variant]) === undefined) continue;
      const out = flat(doc, ['tool', variant]);
      set(out, 'variant', variant, doc.lineOf(['tool', variant]));
      return makeFacts('pyright', out);
    }
    return null;
  }
  const doc = f.json();
  const out = flat(doc);
  set(out, 'variant', 'pyright', 1);
  return makeFacts('pyright', out);
}
