export interface AllowTrailer {
  ruleId: string;
  subject?: string;
  reason: string;
  raw: string;
  /** Where the line came from, when not a commit message. */
  location?: string;
}

const SEPARATOR = /\s+(?:—|–|--|-)\s+|:\s+/;

/**
 * Parses `Goodhart-Allow: <rule-id> [<subject>] — <reason>` trailers from commit messages.
 * The separator may be an em dash, `--`, ` - ` or `: `.
 */
export function parseAllowTrailers(messages: string[]): AllowTrailer[] {
  const out: AllowTrailer[] = [];
  for (const msg of messages) {
    for (const line of msg.split(/\r?\n/)) {
      const m = /^\s*Goodhart-Allow:\s*(.+)$/i.exec(line);
      if (!m?.[1]) continue;
      const body = m[1].trim();
      const sep = SEPARATOR.exec(body);
      const head = sep ? body.slice(0, sep.index).trim() : body;
      const reason = sep ? body.slice(sep.index + sep[0].length).trim() : '';
      const [ruleId = '', subject] = head.split(/\s+/);
      const trailer: AllowTrailer = { ruleId, reason, raw: line.trim() };
      if (subject) trailer.subject = subject;
      out.push(trailer);
    }
  }
  return out;
}
