import precision from '../rules/precision.json' with { type: 'json' };
import type { Rule } from '../types.ts';

export interface PrecisionEntry {
  labeled: number;
  tp: number;
  tj: number;
  fp: number;
  unsure: number;
  precision: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  status: 'stable' | 'experimental' | 'insufficient-data';
}

export interface PrecisionFile {
  generatedAt: string | null;
  source: string;
  rules: Record<string, PrecisionEntry>;
}

export const PRECISION = precision as PrecisionFile;

/** Status after the bench precision gate; falls back to the rule's initial status. */
export function effectiveStatus(rule: Pick<Rule, 'id' | 'status'>): 'stable' | 'experimental' {
  const entry = PRECISION.rules[rule.id];
  if (entry && (entry.status === 'stable' || entry.status === 'experimental')) return entry.status;
  return rule.status;
}

export function precisionOf(ruleId: string): PrecisionEntry | undefined {
  return PRECISION.rules[ruleId];
}
