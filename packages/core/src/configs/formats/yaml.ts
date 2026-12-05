import { isMap, isScalar, isSeq, LineCounter, parseDocument, type Node as YamlNode } from 'yaml';
import type { GateValue } from '../../types.ts';
import type { ParsedDoc, PathSeg } from './doc.ts';

/** Parses YAML with line positions. Multi-document files use the first document. */
export function parseYaml(text: string): ParsedDoc & { errors: number } {
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, uniqueKeys: false, prettyErrors: false, strict: false });
  let value: GateValue | undefined;
  try {
    value = doc.toJS({ maxAliasCount: 100 }) as GateValue | undefined;
  } catch {
    value = undefined;
  }
  return {
    value: value === null ? undefined : value,
    errors: doc.errors.length,
    unresolved: new Set(),
    lineOf(path: PathSeg[]) {
      for (let n = path.length; n >= 0; n--) {
        const sub = path.slice(0, n);
        const node = (sub.length === 0 ? doc.contents : doc.getIn(sub, true)) as YamlNode | null | undefined;
        const keyNode = n > 0 ? findKeyNode(doc.contents as YamlNode | null, sub) : undefined;
        const range = keyNode?.range ?? node?.range;
        if (range) return lineCounter.linePos(range[0]).line;
      }
      return 1;
    },
  };
}

function findKeyNode(root: YamlNode | null, path: PathSeg[]): YamlNode | undefined {
  let cur: unknown = root;
  let keyNode: YamlNode | undefined;
  for (const seg of path) {
    if (isMap(cur)) {
      const pair = cur.items.find((p) => (isScalar(p.key) ? String(p.key.value) : String(p.key)) === String(seg));
      if (!pair) return undefined;
      keyNode = isScalar(pair.key) ? (pair.key as YamlNode) : undefined;
      cur = pair.value;
    } else if (isSeq(cur) && typeof seg === 'number') {
      const item = cur.items[seg];
      keyNode = item as YamlNode | undefined;
      cur = item;
    } else {
      return undefined;
    }
  }
  return keyNode;
}
