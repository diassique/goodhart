import type { GateFacts, GateSetting } from '../../types.ts';
import { type ConfigFile, flat, makeFacts, set } from '../file.ts';
import { githubActions } from './gha.ts';

const DISABLE_RE = /\bGOODHART_DISABLE\b\s*[=:]\s*["']?(?:1|true|yes)\b/i;

/**
 * Goodhart itself: `.goodhart.yml` settings; workflow steps that run Goodhart;
 * `GOODHART_DISABLE` set in workflows, `.env*`, package.json scripts or Makefiles.
 */
export function goodhart(f: ConfigFile): GateFacts {
  const out = new Map<string, GateSetting>();
  if (/^(?:\.goodhart\.ya?ml|goodhart\.config\.json)$/.test(f.name)) {
    const doc = f.name.endsWith('.json') ? f.json() : f.yaml();
    flat(doc, [], [], out);
    set(out, 'config-file', true, 1);
    return makeFacts('goodhart', out);
  }
  if (DISABLE_RE.test(f.text)) set(out, 'GOODHART_DISABLE', true, f.lineOfText(/GOODHART_DISABLE/));
  if (f.path.startsWith('.github/workflows/')) {
    const gha = githubActions(f);
    const steps = (gha.commands ?? []).filter((c) => /goodhart/i.test(`${c.uses ?? ''} ${c.run}`));
    const facts = makeFacts('goodhart', out);
    facts.commands = steps;
    return facts;
  }
  return makeFacts('goodhart', out);
}
