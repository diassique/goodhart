import type { Confidence, Finding, Grade, Severity } from './types.ts';

const BASE: Record<Severity, number> = { high: 30, medium: 12, low: 4 };
const FACTOR: Record<Confidence, number> = { high: 1.0, medium: 0.7, low: 0.4 };

/** Gate integrity: 100 − Σ base[severity] × factor[confidence], floored at 0. */
export function computeScore(findings: ReadonlyArray<Pick<Finding, 'severity' | 'confidence'>>): { score: number; grade: Grade } {
  const penalty = findings.reduce((sum, f) => sum + BASE[f.severity] * FACTOR[f.confidence], 0);
  const score = Math.max(0, Math.round(100 - penalty));
  return { score, grade: gradeOf(score) };
}

export function gradeOf(score: number): Grade {
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  if (score >= 40) return 'D';
  return 'F';
}
