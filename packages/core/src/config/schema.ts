import { z } from 'zod';
import type { AllowEntry, UserConfig } from './types.ts';

export const severityLevel = z.enum(['off', 'low', 'medium', 'high']);
export const failOnLevel = z.enum(['high', 'medium', 'low', 'none']);
export const confidenceLevel = z.enum(['high', 'medium', 'low']);

const ruleSetting = z.union([
  severityLevel,
  z.strictObject({
    severity: severityLevel.optional(),
    options: z.record(z.string(), z.unknown()).optional(),
  }),
]);

const dateLike = z.union([z.string(), z.date()]).transform((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v));

export const allowEntrySchema = z.strictObject({
  rule: z.string().min(1),
  path: z.string().min(1).optional(),
  subject: z.string().min(1).optional(),
  reason: z.string(),
  until: dateLike.optional(),
});

export const userConfigSchema = z.strictObject({
  preset: z.enum(['recommended', 'strict', 'all']).optional(),
  failOn: failOnLevel.optional(),
  minConfidence: confidenceLevel.optional(),
  rules: z.record(z.string(), ruleSetting).optional(),
  paths: z
    .strictObject({
      tests: z.array(z.string()).optional(),
      ignore: z.array(z.string()).optional(),
    })
    .optional(),
  assertionHelpers: z
    .strictObject({
      python: z.array(z.string()).optional(),
      javascript: z.array(z.string()).optional(),
      go: z.array(z.string()).optional(),
    })
    .optional(),
  allow: z.array(allowEntrySchema).optional(),
  hook: z
    .strictObject({
      blockOn: z.enum(['high', 'medium']).optional(),
      maxBlocksPerSession: z.number().int().min(1).optional(),
      timeoutMs: z.number().int().min(100).optional(),
      protocol: z.enum(['json', 'exit2']).optional(),
    })
    .optional(),
});

export type { AllowEntry, UserConfig } from './types.ts';

export type ParsedUserConfig = UserConfig;

// Compile-time checks that the interfaces and the schema stay in sync.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _parsedMatches: Same<z.output<typeof userConfigSchema>, UserConfig> = true;
const _allowMatches: Same<z.output<typeof allowEntrySchema>, AllowEntry> = true;
void _parsedMatches;
void _allowMatches;
