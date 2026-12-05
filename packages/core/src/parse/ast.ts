import type { Range } from '../types.ts';
import type { Node } from './treesitter.ts';

export function rangeOf(node: Node): Range {
  return {
    startLine: node.startPosition.row + 1,
    endLine: node.endPosition.row + 1,
    startCol: node.startPosition.column + 1,
    endCol: node.endPosition.column + 1,
  };
}

export function lineOf(node: Node): number {
  return node.startPosition.row + 1;
}

/** Depth-first walk. Return false from `visit` to skip a node's children. */
export function walk(node: Node, visit: (n: Node) => boolean | undefined): void {
  const stack: Node[] = [node];
  while (stack.length > 0) {
    const n = stack.pop() as Node;
    if (visit(n) === false) continue;
    const children = n.namedChildren;
    for (let i = children.length - 1; i >= 0; i--) {
      const c = children[i];
      if (c) stack.push(c);
    }
  }
}

export function descendants(node: Node, types: string | string[]): Node[] {
  const set = new Set(Array.isArray(types) ? types : [types]);
  const out: Node[] = [];
  walk(node, (n) => {
    if (set.has(n.type)) out.push(n);
    return true;
  });
  return out;
}

export function ancestors(node: Node): Node[] {
  const out: Node[] = [];
  let p = node.parent;
  while (p) {
    out.push(p);
    p = p.parent;
  }
  return out;
}

export function firstAncestor(node: Node, types: string[], stopAt?: (n: Node) => boolean): Node | null {
  let p = node.parent;
  while (p) {
    if (stopAt?.(p)) return null;
    if (types.includes(p.type)) return p;
    p = p.parent;
  }
  return null;
}

export function isWithin(inner: Node, outer: Node): boolean {
  return inner.startIndex >= outer.startIndex && inner.endIndex <= outer.endIndex;
}

export function field(node: Node, name: string): Node | null {
  return node.childForFieldName(name);
}

export function named(node: Node | null | undefined): Node[] {
  return node ? node.namedChildren.filter((c): c is Node => c !== null && c.type !== 'comment') : [];
}

/** Text clipped to `max` characters. */
export function clipText(text: string, max = 300): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Source line(s) of a node, trimmed. */
export function lineText(lines: string[], node: Node): string {
  const start = node.startPosition.row;
  const end = Math.min(node.endPosition.row, start + 4);
  return lines
    .slice(start, end + 1)
    .map((l) => l.replace(/\s+$/, ''))
    .join('\n')
    .trim();
}
