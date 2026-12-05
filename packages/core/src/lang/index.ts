import { suppressionsFromComments } from '../facts/suppressions.ts';
import { parse, parseErrorRatio } from '../parse/treesitter.ts';
import type { Language } from '../types.ts';
import { collectComments, type ExtractedFacts, type ExtractOptions, firstCodeLine, isGenerated } from './common.ts';
import { extractGo } from './go/extract.ts';
import { extractJavaScript } from './javascript/extract.ts';
import { extractPython } from './python/extract.ts';

export interface ExtractResult {
  facts: ExtractedFacts;
  parseErrorRatio: number;
}

/** Parses a file and extracts its code facts. */
export async function extractFacts(lang: Language, text: string, opts: Omit<ExtractOptions, 'lang'>): Promise<ExtractResult> {
  const tree = await parse(lang, text);
  try {
    const root = tree.rootNode;
    const full: ExtractOptions = { ...opts, lang };
    const facts =
      lang === 'python'
        ? extractPython(root, text, full)
        : lang === 'go'
          ? extractGo(root, text, full)
          : extractJavaScript(root, text, full);
    const lines = text.split('\n');
    facts.comments = collectComments(root, lines);
    facts.suppressions.push(...suppressionsFromComments(facts.comments, lang, (n) => lines[n - 1] ?? '', firstCodeLine(root)));
    facts.suppressions.sort((a, b) => a.range.startLine - b.range.startLine || (a.range.startCol ?? 0) - (b.range.startCol ?? 0));
    facts.generated = isGenerated(text);
    return { facts, parseErrorRatio: parseErrorRatio(root) };
  } finally {
    tree.delete();
  }
}
