import type { Report, ReportFormat } from '../types.ts';
import { formatAgent } from './agent.ts';
import { formatGithub } from './github.ts';
import { formatJson } from './json.ts';
import { formatMarkdown, type MarkdownOptions } from './markdown.ts';
import { formatPretty, type PrettyOptions } from './pretty.ts';
import { formatSarif } from './sarif.ts';

export interface FormatOptions extends PrettyOptions, MarkdownOptions {
  deterministic?: boolean;
}

export const FORMATS: ReadonlyArray<ReportFormat> = ['pretty', 'json', 'sarif', 'markdown', 'github', 'agent'];

/** Renders a report in one of the output formats. */
export function formatReport(report: Report, format: ReportFormat = 'pretty', opts: FormatOptions = {}): string {
  switch (format) {
    case 'pretty':
      return formatPretty(report, opts);
    case 'json':
      return formatJson(report, opts.deterministic ? { deterministic: true } : {});
    case 'sarif':
      return formatSarif(report);
    case 'markdown':
      return formatMarkdown(report, opts);
    case 'github':
      return formatGithub(report);
    case 'agent':
      return formatAgent(report);
    default:
      throw new Error(`Unknown format: ${String(format)}`);
  }
}

export { MARKDOWN_MARKER } from './markdown.ts';
export { formatAgent, formatGithub, formatJson, formatMarkdown, formatPretty, formatSarif };
