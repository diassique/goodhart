export interface AllowItem {
  /** Full rule id or `category/*`. */
  rule: string;
  /** Optional subject (test name) after the rule id. */
  name?: string;
}

export interface AllowComment {
  line: number;
  items: AllowItem[];
  reason: string;
  /** Set when the comment does not count (e.g. "missing reason"). */
  rejected?: string;
  /** The comment is alone on its line. */
  ownLine: boolean;
  text: string;
}

const MIN_REASON = 8;
const COMMENT_START = /(?:#|\/\/|\/\*|<!--|^\s*\*|;)\s*goodhart-allow\b/;
const COMMENT_ONLY = /^\s*(?:#|\/\/|\/\*|\*|<!--|;)/;

/** Whether a line contains nothing but a comment. */
export function isCommentOnly(line: string): boolean {
  return COMMENT_ONLY.test(line);
}

/** Parses `goodhart-allow <rule-id>[, <rule-id> [name]…]: <reason>` comments. */
export function parseAllowComments(text: string): AllowComment[] {
  const out: AllowComment[] = [];
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    const idx = line.indexOf('goodhart-allow');
    if (idx === -1) return;
    const prefix = line.slice(0, idx + 'goodhart-allow'.length);
    if (!COMMENT_START.test(prefix)) return;
    let rest = line.slice(idx + 'goodhart-allow'.length);
    rest = rest.replace(/\s*(?:\*\/|-->)\s*$/, '');
    const sep = /:\s/.exec(rest) ?? (rest.trimEnd().endsWith(':') ? { index: rest.trimEnd().length - 1, 0: ':' } : null);
    const spec = (sep ? rest.slice(0, sep.index) : rest).trim();
    const reason = sep ? rest.slice(sep.index + sep[0].length).trim() : '';
    const items: AllowItem[] = spec
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const [rule = '', ...name] = s.split(/\s+/);
        const item: AllowItem = { rule };
        if (name.length > 0) item.name = name.join(' ');
        return item;
      });
    const comment: AllowComment = {
      line: i + 1,
      items,
      reason,
      ownLine: isCommentOnly(line),
      text: line.trim(),
    };
    if (items.length === 0 || items.some((it) => it.rule === '*' || !/^[a-z]+\/(?:\*|[a-z0-9-]+)$/.test(it.rule))) {
      comment.rejected = 'invalid rule id';
    } else if (reason.length < MIN_REASON) {
      comment.rejected = 'missing reason';
    }
    out.push(comment);
  });
  return out;
}

export function ruleMatches(pattern: string, ruleId: string): boolean {
  if (pattern === ruleId) return true;
  if (pattern.endsWith('/*')) return ruleId.startsWith(pattern.slice(0, -1));
  return false;
}
