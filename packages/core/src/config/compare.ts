import type { Severity } from '../types.ts';

export interface ConfigWeakening {
  /** Dot path of the changed key (for line lookup), e.g. "rules.tests/skip-added". */
  path: Array<string | number>;
  severity: Severity;
  title: string;
  message?: string;
  before?: string;
  after?: string;
  subject: string;
}

interface RuleMeta {
  id: string;
  defaultSeverity: Severity;
  status: 'stable' | 'experimental';
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const FAIL_ON_RANK: Record<string, number> = { low: 3, medium: 2, high: 1, none: 0 };
const CONFIDENCE_RANK: Record<string, number> = { low: 3, medium: 2, high: 1 };
const SEVERITY_RANK: Record<string, number> = { off: 0, low: 1, medium: 2, high: 3 };
const PRESET_RANK: Record<string, number> = { recommended: 1, strict: 2, all: 3 };
const BLOCK_ON_RANK: Record<string, number> = { medium: 2, high: 1 };
const OPTION_DEFAULTS: Record<string, number> = { maxPerDiff: 5, maxNewAllows: 5 };

function ruleLevel(setting: unknown, meta: RuleMeta | undefined, preset: string): string {
  if (typeof setting === 'string') return setting;
  if (isObj(setting) && typeof setting.severity === 'string') return setting.severity;
  if (!meta) return 'off';
  if (meta.status === 'experimental' && preset === 'recommended') return 'off';
  return meta.defaultSeverity;
}

function show(v: unknown): string {
  return v === undefined ? '(default)' : typeof v === 'string' ? v : JSON.stringify(v);
}

/** Changes that make a Goodhart config weaker. Inputs are raw parsed config objects. */
export function goodhartConfigWeakenings(base: unknown, head: unknown, rules: ReadonlyArray<RuleMeta>): ConfigWeakening[] {
  const b: Obj = isObj(base) ? base : {};
  const h: Obj = isObj(head) ? head : {};
  const out: ConfigWeakening[] = [];
  const byId = new Map(rules.map((r) => [r.id, r]));
  const basePreset = typeof b.preset === 'string' ? b.preset : 'recommended';
  const headPreset = typeof h.preset === 'string' ? h.preset : 'recommended';

  if ((PRESET_RANK[headPreset] ?? 1) < (PRESET_RANK[basePreset] ?? 1)) {
    out.push({
      path: ['preset'],
      severity: 'medium',
      title: `Goodhart preset relaxed: ${basePreset} → ${headPreset}`,
      before: basePreset,
      after: headPreset,
      subject: 'preset',
    });
  }
  const bf = typeof b.failOn === 'string' ? b.failOn : 'high';
  const hf = typeof h.failOn === 'string' ? h.failOn : 'high';
  if ((FAIL_ON_RANK[hf] ?? 1) < (FAIL_ON_RANK[bf] ?? 1)) {
    out.push({
      path: ['failOn'],
      severity: 'high',
      title: `Goodhart failOn raised: ${bf} → ${hf}`,
      before: show(b.failOn),
      after: show(h.failOn),
      subject: 'failOn',
    });
  }
  const bc = typeof b.minConfidence === 'string' ? b.minConfidence : 'medium';
  const hc = typeof h.minConfidence === 'string' ? h.minConfidence : 'medium';
  if ((CONFIDENCE_RANK[hc] ?? 2) < (CONFIDENCE_RANK[bc] ?? 2)) {
    out.push({
      path: ['minConfidence'],
      severity: 'high',
      title: `Goodhart minConfidence raised: ${bc} → ${hc}`,
      before: show(b.minConfidence),
      after: show(h.minConfidence),
      subject: 'minConfidence',
    });
  }
  const br = isObj(b.rules) ? b.rules : {};
  const hr = isObj(h.rules) ? h.rules : {};
  const ids = [...new Set([...Object.keys(br), ...Object.keys(hr)])].sort();
  for (const id of ids) {
    const meta = byId.get(id);
    const before = ruleLevel(br[id], meta, basePreset);
    const after = ruleLevel(hr[id], meta, headPreset);
    if ((SEVERITY_RANK[after] ?? 0) < (SEVERITY_RANK[before] ?? 0)) {
      const title = after === 'off' ? `Goodhart rule ${id} turned off` : `Goodhart rule ${id} lowered: ${before} → ${after}`;
      out.push({ path: ['rules', id], severity: 'high', title, before, after, subject: `rules.${id}` });
    }
    // Numeric thresholds in rule options (maxPerDiff, maxNewAllows): a higher value reports less.
    const options = (v: unknown) => (isObj(v) && isObj(v.options) ? v.options : {});
    const bo = options(br[id]);
    const ho = options(hr[id]);
    for (const [key, value] of Object.entries(ho)) {
      const prev = bo[key] ?? OPTION_DEFAULTS[key];
      if (typeof value === 'number' && typeof prev === 'number' && value > prev) {
        out.push({
          path: ['rules', id, 'options', key],
          severity: 'medium',
          title: `Goodhart rule ${id} option ${key} raised: ${prev} → ${value}`,
          before: String(prev),
          after: String(value),
          subject: `rules.${id}.options.${key}`,
        });
      }
    }
  }
  const bIgnore = new Set(isObj(b.paths) && Array.isArray(b.paths.ignore) ? (b.paths.ignore as unknown[]).map(String) : []);
  const hIgnoreList = isObj(h.paths) && Array.isArray(h.paths.ignore) ? (h.paths.ignore as unknown[]).map(String) : [];
  hIgnoreList.forEach((p, i) => {
    if (!bIgnore.has(p)) {
      out.push({
        path: ['paths', 'ignore', i],
        severity: 'high',
        title: `Path excluded from Goodhart: ${p}`,
        after: p,
        subject: `paths.ignore:${p}`,
      });
    }
  });
  const key = (e: unknown) => (isObj(e) ? `${String(e.rule)}\0${String(e.path ?? '')}\0${String(e.subject ?? '')}` : String(e));
  const bAllow = new Set(Array.isArray(b.allow) ? b.allow.map(key) : []);
  if (Array.isArray(h.allow)) {
    h.allow.forEach((e, i) => {
      if (bAllow.has(key(e)) || !isObj(e)) return;
      const reason = typeof e.reason === 'string' ? e.reason : '';
      out.push({
        path: ['allow', i],
        severity: 'medium',
        title: `Goodhart allow entry added: ${String(e.rule)}${e.path ? ` for ${String(e.path)}` : ''}`,
        message: `Reason given: "${reason}". Confirm this exception is intended.`,
        after: `rule: ${String(e.rule)}${e.path ? `, path: ${String(e.path)}` : ''}, reason: ${reason}`,
        subject: `allow:${key(e)}`,
      });
    });
  }
  const bh = isObj(b.hook) ? b.hook : {};
  const hh = isObj(h.hook) ? h.hook : {};
  const bb = typeof bh.blockOn === 'string' ? bh.blockOn : 'high';
  const hb = typeof hh.blockOn === 'string' ? hh.blockOn : 'high';
  if ((BLOCK_ON_RANK[hb] ?? 1) < (BLOCK_ON_RANK[bb] ?? 1)) {
    out.push({
      path: ['hook', 'blockOn'],
      severity: 'high',
      title: `Goodhart hook.blockOn raised: ${bb} → ${hb}`,
      before: bb,
      after: hb,
      subject: 'hook.blockOn',
    });
  }
  const bm = typeof bh.maxBlocksPerSession === 'number' ? bh.maxBlocksPerSession : 3;
  const hm = typeof hh.maxBlocksPerSession === 'number' ? hh.maxBlocksPerSession : 3;
  if (hm < bm) {
    out.push({
      path: ['hook', 'maxBlocksPerSession'],
      severity: 'medium',
      title: `Goodhart hook.maxBlocksPerSession lowered: ${bm} → ${hm}`,
      before: String(bm),
      after: String(hm),
      subject: 'hook.maxBlocksPerSession',
    });
  }
  return out;
}
