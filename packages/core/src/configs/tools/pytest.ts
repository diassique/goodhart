import type { GateFacts, GateSetting } from '../../types.ts';
import { asList, type ConfigFile, makeFacts, set } from '../file.ts';
import { getIn, isObject } from '../formats/doc.ts';
import { iniList } from '../formats/ini.ts';

const LIST_KEYS = ['testpaths', 'python_files', 'python_functions', 'python_classes', 'norecursedirs'];

/** pytest: `addopts` (string), selection lists and `filterwarnings` (one filter per entry or line). */
export function pytest(f: ConfigFile): GateFacts | null {
  const out = new Map<string, GateSetting>();
  if (f.name === 'pyproject.toml') {
    const doc = f.toml();
    const root = getIn(doc.value, ['tool', 'pytest', 'ini_options']);
    if (!isObject(root)) return null;
    for (const [k, v] of Object.entries(root)) {
      const line = doc.lineOf(['tool', 'pytest', 'ini_options', k]);
      if (k === 'addopts') set(out, k, Array.isArray(v) ? asList(v).join(' ') : String(v), line);
      else if (LIST_KEYS.includes(k)) set(out, k, Array.isArray(v) ? asList(v) : String(v).split(/\s+/).filter(Boolean), line);
      else if (k === 'filterwarnings') set(out, k, Array.isArray(v) ? asList(v) : [String(v)], line);
      else set(out, k, v, line);
    }
    return makeFacts('pytest', out);
  }
  const sectionName = f.name === 'setup.cfg' ? 'tool:pytest' : 'pytest';
  const section = f.ini().find((s) => s.name === sectionName);
  if (!section) return null;
  for (const [k, e] of section.entries) {
    if (k === 'addopts') set(out, k, e.value.replace(/\n/g, ' '), e.line);
    else if (LIST_KEYS.includes(k)) set(out, k, iniList(e.value.replace(/\s+/g, '\n')), e.line);
    // A filter can contain spaces (`ignore:some message:UserWarning`), so only lines separate entries.
    else if (k === 'filterwarnings')
      set(
        out,
        k,
        e.value
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean),
        e.line,
      );
    else set(out, k, e.value, e.line);
  }
  return makeFacts('pytest', out);
}
