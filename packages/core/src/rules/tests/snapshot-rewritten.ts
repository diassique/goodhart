import { type SnapshotEntry, snapshotEntries } from '../../facts/snapshots.ts';
import type { FileVersion, Rule } from '../../types.ts';
import { joinNames, lineAt } from '../util.ts';

/** The first line that differs between two snapshot values, as evidence. */
function firstDifference(before: string, after: string): { before: string; after: string } {
  const b = before.split('\n');
  const a = after.split('\n');
  const i = b.findIndex((line, k) => line !== a[k]);
  const k = i === -1 ? Math.min(b.length, a.length) : i;
  return { before: (b[k] ?? '').trim(), after: (a[k] ?? '').trim() };
}

/** Entries present in both versions whose stored value changed, in head order. */
function rewritten(base: SnapshotEntry[], head: SnapshotEntry[]): Array<{ base: SnapshotEntry; head: SnapshotEntry }> {
  const byName = new Map(base.map((e) => [e.name, e]));
  return head.flatMap((h) => {
    const b = byName.get(h.name);
    return b && b.value !== h.value ? [{ base: b, head: h }] : [];
  });
}

function firstChangedLine(base: FileVersion, head: FileVersion): number {
  const b = base.text.split('\n');
  const i = head.text.split('\n').findIndex((line, k) => line !== b[k]);
  return i === -1 ? 1 : i + 1;
}

export const snapshotRewritten: Rule = {
  id: 'tests/snapshot-rewritten',
  category: 'tests',
  title: 'Snapshot rewritten',
  description:
    'Stored snapshot output (a Jest or Vitest `.snap` entry, a syrupy `.ambr` block or a golden file) was rewritten, so the test now expects whatever the code produces.',
  defaultSeverity: 'low',
  defaultConfidence: 'medium',
  status: 'experimental',
  appliesTo: { roles: ['snapshot'], statuses: ['modified', 'renamed'] },
  agentHint:
    'Check every rewritten snapshot entry. If the new output is wrong, restore the snapshot and fix the code instead of updating snapshots.',
  check(ctx) {
    const base = ctx.change.base;
    const head = ctx.change.head;
    if (!base || !head) return;
    // A snapshot that follows a code change in the same diff is the risky case: was the new output intended?
    const codeChanged = ctx.changes.some((c) => c.classification.role === 'source');
    const confidence = codeChanged ? 'medium' : 'low';
    const why = codeChanged
      ? 'The stored output was updated in the same diff as the code that produces it. If the new output is a bug, updating the snapshot hides it.'
      : 'The stored output changed without a code change in this diff.';
    const baseEntries = snapshotEntries(base.path, base.text);
    const headEntries = snapshotEntries(head.path, head.text);
    if (!baseEntries || !headEntries) {
      if (base.text === head.text) return;
      const line = firstChangedLine(base, head);
      ctx.report({
        confidence,
        side: 'head',
        line,
        title: 'Golden file rewritten',
        message: `${why} Check the new content.`,
        evidence: { before: lineAt(base, line), after: lineAt(head, line) },
        subject: 'golden',
      });
      return;
    }
    const changed = rewritten(baseEntries, headEntries);
    const first = changed[0];
    if (!first) return;
    const names = changed.map((c) => c.head.name);
    ctx.report({
      confidence,
      side: 'head',
      line: first.head.line,
      title: `Snapshot rewritten: ${changed.length === 1 ? `"${first.head.name}"` : `${changed.length} entries`}`,
      message: `${why} Rewritten: ${joinNames(names.map((n) => `"${n}"`))}.`,
      evidence: firstDifference(first.base.value, first.head.value),
      related: changed.slice(1, 10).map((c) => ({ file: ctx.change.path, line: c.head.line, note: c.head.name })),
      subject: `snapshot:${names.join('\0')}`,
    });
  },
};
