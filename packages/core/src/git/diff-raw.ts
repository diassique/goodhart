import type { RawChange, ReportWarning } from '../types.ts';

const ZERO_OID = /^0+$/;

export interface ParsedRaw {
  changes: RawChange[];
  warnings: ReportWarning[];
}

function isSpecialMode(mode: string): boolean {
  return mode === '160000' || mode === '120000';
}

/** Parses `git diff --raw -z --no-abbrev` output. */
export function parseDiffRaw(out: Buffer | string): ParsedRaw {
  const text = typeof out === 'string' ? out : out.toString('utf8');
  const parts = text.split('\0');
  const changes: RawChange[] = [];
  const warnings: ReportWarning[] = [];
  let i = 0;
  while (i < parts.length) {
    const header = parts[i] ?? '';
    if (!header.startsWith(':')) {
      i++;
      continue;
    }
    const fields = header.slice(1).split(' ');
    const oldMode = fields[0] ?? '';
    const newMode = fields[1] ?? '';
    const oldOid = fields[2] ?? '';
    const newOid = fields[3] ?? '';
    const statusField = fields[4] ?? '';
    const letter = statusField.charAt(0);
    const score = Number.parseInt(statusField.slice(1), 10);
    const twoPaths = letter === 'R' || letter === 'C';
    const p1 = parts[i + 1] ?? '';
    const p2 = twoPaths ? (parts[i + 2] ?? '') : undefined;
    i += twoPaths ? 3 : 2;

    if (isSpecialMode(oldMode) || isSpecialMode(newMode)) continue;

    const baseOid = ZERO_OID.test(oldOid) ? undefined : oldOid;
    const headOid = ZERO_OID.test(newOid) ? undefined : newOid;
    const withOids = (c: RawChange): RawChange => {
      if (baseOid && c.status !== 'added') c.baseOid = baseOid;
      if (headOid && c.status !== 'deleted') c.headOid = headOid;
      return c;
    };
    switch (letter) {
      case 'A':
        changes.push(withOids({ status: 'added', path: p1 }));
        break;
      case 'M':
        changes.push(withOids({ status: 'modified', path: p1 }));
        break;
      case 'T':
        if (oldMode.startsWith('100') && newMode.startsWith('100')) {
          changes.push(withOids({ status: 'modified', path: p1 }));
        }
        break;
      case 'D':
        changes.push(withOids({ status: 'deleted', path: p1 }));
        break;
      case 'R':
        changes.push(
          withOids({
            status: 'renamed',
            path: p2 ?? p1,
            oldPath: p1,
            similarity: Number.isFinite(score) ? score : 100,
          }),
        );
        break;
      case 'C':
        changes.push(withOids({ status: 'added', path: p2 ?? p1 }));
        break;
      case 'U':
        warnings.push({ code: 'merge-conflict', message: 'Unmerged file skipped', file: p1 });
        break;
      default:
        break;
    }
  }
  return { changes, warnings };
}
