import pkg from '../package.json' with { type: 'json' };

export const VERSION: string = pkg.version;
export const DOCS_BASE = 'https://github.com/diassique/goodhart/blob/main/docs/rules';
export const HOMEPAGE = 'https://github.com/diassique/goodhart';

export function docsUrl(ruleId: string): string {
  return `${DOCS_BASE}/${ruleId}.md`;
}

/** A new false-positive issue with the rule and the version filled in; the code stays with the user. */
export function falsePositiveUrl(ruleId: string): string {
  const q = new URLSearchParams({ template: 'false-positive.yml', title: `False positive: ${ruleId}`, rule: ruleId, version: VERSION });
  return `${HOMEPAGE}/issues/new?${q.toString()}`;
}
