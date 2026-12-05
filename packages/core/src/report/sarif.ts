import { RULES } from '../rules/index.ts';
import type { Finding, Report } from '../types.ts';
import { docsUrl, HOMEPAGE } from '../version.ts';

const LEVEL: Record<Finding['severity'], 'error' | 'warning' | 'note'> = { high: 'error', medium: 'warning', low: 'note' };

function result(f: Finding): Record<string, unknown> {
  const physical: Record<string, unknown> = { artifactLocation: { uri: f.file } };
  const properties: Record<string, unknown> = { confidence: f.confidence, category: f.category };
  if (f.side === 'head' && f.line !== undefined) {
    physical.region = { startLine: f.line, ...(f.endLine !== undefined ? { endLine: f.endLine } : {}) };
  } else if (f.side === 'base') {
    properties.side = 'base';
    if (f.line !== undefined) properties.baseLine = f.line;
  }
  const r: Record<string, unknown> = {
    ruleId: f.ruleId,
    level: LEVEL[f.severity],
    message: { text: f.message ? `${f.title}. ${f.message}` : f.title },
    locations: [{ physicalLocation: physical }],
    partialFingerprints: { 'goodhart/v1': f.fingerprint },
    properties,
  };
  if (f.allowed) {
    r.suppressions = [{ kind: f.allowed.source === 'comment' ? 'inSource' : 'external', justification: f.allowed.reason }];
  }
  return r;
}

/** SARIF 2.1.0. */
export function formatSarif(r: Report): string {
  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'goodhart',
            version: r.tool.version,
            informationUri: HOMEPAGE,
            rules: RULES.map((rule) => ({
              id: rule.id,
              name: rule.id.replace(/[/-](\w)/g, (_, ch: string) => ch.toUpperCase()),
              shortDescription: { text: rule.title },
              fullDescription: { text: rule.description },
              helpUri: docsUrl(rule.id),
              defaultConfiguration: { level: LEVEL[rule.defaultSeverity] },
              properties: { category: rule.category, status: rule.status },
            })),
          },
        },
        results: [...r.findings, ...r.allowedFindings].map(result),
      },
    ],
  };
  return `${JSON.stringify(sarif, null, 2)}\n`;
}
