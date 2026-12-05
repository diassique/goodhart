import { collapseWhitespace } from './facts/normalize.ts';
import { sha256 } from './util/hash.ts';

/** Line-independent finding fingerprint. */
export function fingerprint(f: {
  ruleId: string;
  file: string;
  subject?: string;
  title: string;
  evidence?: { before?: string; after?: string };
}): string {
  const tail = collapseWhitespace(f.evidence?.after ?? f.evidence?.before ?? f.title);
  return sha256(`${f.ruleId}\0${f.file}\0${f.subject ?? ''}\0${tail}`).slice(0, 16);
}
