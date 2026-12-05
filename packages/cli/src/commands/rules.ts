import { docsUrl, effectiveStatus, GoodhartError, getRule, precisionOf, RULES } from '@goodhart/core';
import type { Io } from '../io.ts';

/** `goodhart rules [--json]` */
export function runRules(flags: { json?: boolean }, io: Io): number {
  const rows = RULES.map((r) => {
    const status = effectiveStatus(r);
    const p = precisionOf(r.id);
    return {
      id: r.id,
      category: r.category,
      title: r.title,
      severity: r.defaultSeverity,
      confidence: r.defaultConfidence,
      status,
      enabledByDefault: status === 'stable',
      precision: p?.precision ?? null,
      labeled: p?.labeled ?? 0,
      docsUrl: docsUrl(r.id),
    };
  });
  if (flags.json) {
    io.stdout(`${JSON.stringify(rows, null, 2)}\n`);
    return 0;
  }
  const idWidth = Math.max(...rows.map((r) => r.id.length)) + 2;
  io.stdout(`${'RULE'.padEnd(idWidth)}${'SEVERITY'.padEnd(10)}${'STATUS'.padEnd(14)}${'DEFAULT'.padEnd(9)}PRECISION\n`);
  for (const r of rows) {
    const precision = r.precision === null ? 'insufficient data' : `${Math.round(r.precision * 100)}% (n=${r.labeled})`;
    io.stdout(
      `${r.id.padEnd(idWidth)}${r.severity.padEnd(10)}${r.status.padEnd(14)}${(r.enabledByDefault ? 'on' : 'off').padEnd(9)}${precision}\n`,
    );
  }
  return 0;
}

/** `goodhart explain <rule-id>` */
export function runExplain(id: string | undefined, io: Io): number {
  if (!id) throw new GoodhartError('USAGE', 'Usage: goodhart explain <rule-id> (see: goodhart rules)');
  const rule = getRule(id);
  if (!rule) throw new GoodhartError('USAGE', `Unknown rule: ${id} (see: goodhart rules)`);
  const status = effectiveStatus(rule);
  const p = precisionOf(rule.id);
  const lines = [
    `${rule.id} — ${rule.title}`,
    '',
    rule.description,
    '',
    `Severity:   ${rule.defaultSeverity} (default)`,
    `Confidence: ${rule.defaultConfidence} (default)`,
    `Status:     ${status}${status === 'experimental' ? ' (enabled in the strict and all presets only)' : ''}`,
    `Precision:  ${p?.precision != null ? `${Math.round(p.precision * 100)}% on ${p.labeled} labeled findings` : 'insufficient data'}`,
    `Applies to: ${rule.appliesTo.roles.join(', ')}${rule.appliesTo.gateKinds ? ` (${rule.appliesTo.gateKinds.join(', ')})` : ''}`,
    '',
    'What to do:',
    `  ${rule.agentHint}`,
    '',
    'Intended change?',
    rule.allowableByComment === false
      ? '  This rule cannot be justified with a comment. Add an allow entry to .goodhart.yml (reviewed against the base version).'
      : `  Add a comment on the line above the finding:  goodhart-allow ${rule.id}: <reason>`,
    '',
    `Docs: ${docsUrl(rule.id)}`,
  ];
  io.stdout(`${lines.join('\n')}\n`);
  return 0;
}
