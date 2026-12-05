export type RuleLevel = 'off' | 'low' | 'medium' | 'high';

/** An allow entry in `.goodhart.yml`. */
export interface AllowEntry {
  rule: string;
  path?: string;
  subject?: string;
  reason: string;
  /** YYYY-MM-DD */
  until?: string;
}

/** `.goodhart.yml`. A plain interface so the public types do not depend on zod. */
export interface UserConfig {
  preset?: 'recommended' | 'strict' | 'all';
  failOn?: 'high' | 'medium' | 'low' | 'none';
  minConfidence?: 'high' | 'medium' | 'low';
  rules?: Record<string, RuleLevel | { severity?: RuleLevel; options?: Record<string, unknown> }>;
  paths?: { tests?: string[]; ignore?: string[] };
  assertionHelpers?: { python?: string[]; javascript?: string[]; go?: string[] };
  allow?: AllowEntry[];
  hook?: { blockOn?: 'high' | 'medium'; maxBlocksPerSession?: number; timeoutMs?: number; protocol?: 'json' | 'exit2' };
}
