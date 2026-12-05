import { findNodeAtLocation, type Node as JsonNode, type ParseError, parseTree } from 'jsonc-parser';
import type { GateValue } from '../../types.ts';
import type { ParsedDoc, PathSeg } from './doc.ts';

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

export function offsetToLine(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((starts[mid] as number) <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

function toValue(node: JsonNode | undefined): GateValue | undefined {
  if (!node) return undefined;
  switch (node.type) {
    case 'object': {
      const obj: Record<string, GateValue> = {};
      for (const prop of node.children ?? []) {
        const [k, v] = prop.children ?? [];
        if (k && typeof k.value === 'string') {
          const value = toValue(v);
          if (value !== undefined) obj[k.value] = value;
        }
      }
      return obj;
    }
    case 'array':
      return (node.children ?? []).map((c) => toValue(c) ?? null);
    case 'string':
    case 'number':
    case 'boolean':
      return node.value as GateValue;
    case 'null':
      return null;
    default:
      return undefined;
  }
}

/** Parses JSON / JSONC (comments and trailing commas allowed). */
export function parseJsonc(text: string): ParsedDoc & { errors: number } {
  const errors: ParseError[] = [];
  const tree = parseTree(text, errors, { allowTrailingComma: true, disallowComments: false });
  const starts = lineStarts(text);
  return {
    value: toValue(tree),
    errors: errors.length,
    unresolved: new Set(),
    lineOf(path: PathSeg[]) {
      if (!tree) return 1;
      for (let n = path.length; n >= 0; n--) {
        const node = findNodeAtLocation(tree, path.slice(0, n));
        if (node) {
          const target = node.parent?.type === 'property' ? node.parent : node;
          return offsetToLine(starts, target.offset);
        }
      }
      return 1;
    },
  };
}
