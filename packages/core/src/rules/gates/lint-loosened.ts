import type { GateFacts, GateValue, Rule, RuleContext, Severity } from '../../types.ts';
import { added, asStrings, dirOf, globMatches, removed, settingEvidence, show } from '../util.ts';

const SEVERITY_NAME = ['off', 'warn', 'error'];
const BIOME_RANK: Record<string, number> = { off: 0, info: 1, warn: 2, on: 3, error: 3 };
const BIOME_PRESET_RANK: Record<string, number> = { none: 0, recommended: 1, all: 2 };

function emit(ctx: RuleContext, kind: GateFacts['kind'], key: string, severity: Severity, title: string, message: string): void {
  const head = ctx.change.head?.gate?.[kind]?.settings.get(key);
  const base = ctx.change.base?.gate?.[kind]?.settings.get(key);
  ctx.report({
    severity,
    confidence: head && !head.resolved ? 'low' : 'high',
    side: head || !base ? 'head' : 'base',
    line: head?.line ?? base?.line ?? 1,
    title,
    message,
    evidence: settingEvidence(ctx.change, kind, key),
    subject: `${kind}:${key}`,
  });
}

function eslint(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  const baseRules = [...b.settings].filter(([k]) => k.startsWith('rules.'));
  const headRules = [...h.settings].filter(([k]) => k.startsWith('rules.'));
  const errorRules = baseRules.filter(([, s]) => s.value === 2);
  // A missing rule may hide in a spread / call that cannot be evaluated; only parts new in head can hide it.
  const newUnresolved = h.unresolved.some((u) => !b.unresolved.includes(u));
  if (errorRules.length >= 3 && headRules.length === 0 && !newUnresolved) {
    emit(
      ctx,
      'eslint',
      'rules',
      'high',
      `All ${baseRules.length} ESLint rules removed from the config`,
      'The rules block was removed, so these checks no longer run.',
    );
    return;
  }
  for (const [k, s] of baseRules) {
    const name = k.slice('rules.'.length);
    const hs = h.settings.get(k);
    const bv = Number(s.value);
    if (!hs) {
      if (bv === 2 && !newUnresolved)
        emit(
          ctx,
          'eslint',
          k,
          'low',
          `ESLint rule ${name} removed from the config (was error)`,
          'The rule may now come from a shared config, or no longer run. Check the effective config.',
        );
      continue;
    }
    const hv = Number(hs.value);
    if (hv < bv)
      emit(
        ctx,
        'eslint',
        k,
        'medium',
        `ESLint rule ${name}: ${SEVERITY_NAME[bv]} → ${SEVERITY_NAME[hv]}`,
        hv === 0 ? 'This rule no longer runs.' : 'Violations of this rule no longer fail the lint.',
      );
  }
  const sources = ctx.knownSourceFiles();
  for (const key of ['ignores', 'ignorePatterns']) {
    const extra = added(asStrings(b.settings.get(key)?.value), asStrings(h.settings.get(key)?.value));
    const hit = globMatches(
      extra.filter((g) => !g.startsWith('!')),
      sources,
      dirOf(ctx.change.path),
    );
    if (hit.length > 0)
      emit(
        ctx,
        'eslint',
        key,
        'medium',
        `ESLint ${key} extended to source files: ${extra.join(', ')}`,
        `Files such as ${hit.slice(0, 3).join(', ')} are no longer linted.`,
      );
  }
  const lostExtends = removed(asStrings(b.settings.get('extends')?.value), asStrings(h.settings.get('extends')?.value));
  if (lostExtends.length > 0)
    emit(
      ctx,
      'eslint',
      'extends',
      'low',
      `ESLint shared config removed: ${lostExtends.join(', ')}`,
      'The rules from this shared config no longer apply.',
    );
}

function biome(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  const be = b.settings.get('linter.enabled')?.value;
  const he = h.settings.get('linter.enabled')?.value;
  if (be !== false && he === false) {
    emit(ctx, 'biome', 'linter.enabled', 'high', 'Biome linter disabled: linter.enabled → false', 'The whole linter was turned off.');
    return;
  }
  if (b.settings.get('linter.rules.recommended')?.value !== false && h.settings.get('linter.rules.recommended')?.value === false) {
    emit(
      ctx,
      'biome',
      'linter.rules.recommended',
      'medium',
      'Biome recommended rules turned off',
      'The recommended rule set no longer applies.',
    );
  }
  for (const [k, s] of b.settings) {
    if (!k.startsWith('linter.rules.') || !k.endsWith('.preset')) continue;
    const hv = h.settings.get(k)?.value;
    const br = BIOME_PRESET_RANK[String(s.value)];
    const hr = BIOME_PRESET_RANK[String(hv ?? 'recommended')];
    if (br !== undefined && hr !== undefined && hr < br) {
      emit(
        ctx,
        'biome',
        k,
        k === 'linter.rules.preset' ? 'high' : 'medium',
        `Biome ${k}: ${show(s.value)} → ${show(hv)}`,
        'Fewer lint rules are enabled by this preset.',
      );
    }
  }
  for (const [k, s] of b.settings) {
    if (!k.startsWith('linter.rules.') || k.endsWith('.recommended') || k.endsWith('.all') || k.endsWith('.preset')) continue;
    const hv = h.settings.get(k)?.value;
    const br = BIOME_RANK[String(s.value)];
    const hr = BIOME_RANK[String(hv)];
    if (br !== undefined && hr !== undefined && hr < br)
      emit(
        ctx,
        'biome',
        k,
        'medium',
        `Biome rule ${k.slice('linter.rules.'.length)}: ${show(s.value)} → ${show(hv)}`,
        'This rule is weaker than before.',
      );
  }
  for (const key of ['files.ignore', 'linter.ignore']) {
    const extra = added(asStrings(b.settings.get(key)?.value), asStrings(h.settings.get(key)?.value));
    if (extra.length > 0)
      emit(ctx, 'biome', key, 'medium', `Biome ${key} extended: ${extra.join(', ')}`, 'More files are excluded from linting.');
  }
  for (const key of ['files.includes', 'linter.includes']) {
    const extra = added(asStrings(b.settings.get(key)?.value), asStrings(h.settings.get(key)?.value)).filter((g) => g.startsWith('!'));
    if (extra.length > 0)
      emit(ctx, 'biome', key, 'medium', `Biome exclusions added: ${extra.join(', ')}`, 'More files are excluded from linting.');
  }
}

function listChecks(ctx: RuleContext, kind: GateFacts['kind'], b: GateFacts, h: GateFacts, label: string): void {
  const list = (f: GateFacts, k: string) => asStrings(f.settings.get(k)?.value);
  for (const key of ['select', 'extend-select']) {
    const lost = removed(list(b, key), list(h, key));
    if (lost.length > 0)
      emit(ctx, kind, key, 'medium', `${label} rules removed from ${key}: ${lost.join(', ')}`, 'These checks no longer run.');
  }
  for (const key of ['ignore', 'extend-ignore']) {
    const extra = added(list(b, key), list(h, key));
    if (extra.length > 0)
      emit(ctx, kind, key, 'medium', `${label} rules ignored: ${key} += ${extra.join(', ')}`, 'These checks no longer report errors.');
  }
  for (const key of ['exclude', 'extend-exclude']) {
    const extra = added(list(b, key), list(h, key));
    if (extra.length > 0)
      emit(ctx, kind, key, 'medium', `${label} ${key} extended: ${extra.join(', ')}`, 'More files are excluded from linting.');
  }
  const sources = ctx.knownSourceFiles();
  for (const [k, s] of h.settings) {
    if (!k.startsWith('per-file-ignores.') && !k.startsWith('extend-per-file-ignores.')) continue;
    const extra = added(asStrings(b.settings.get(k)?.value), asStrings(s.value));
    if (extra.length === 0) continue;
    const glob = k.slice(k.indexOf('.') + 1);
    const hits = globMatches([glob], sources, dirOf(ctx.change.path));
    emit(
      ctx,
      kind,
      k,
      hits.length > 0 ? 'medium' : 'low',
      `${label} per-file ignores added for ${glob}: ${extra.join(', ')}`,
      'These checks no longer report errors for matching files.',
    );
  }
}

function golangci(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  const v = (f: GateFacts, k: string): GateValue | undefined => f.settings.get(k)?.value;
  if (v(b, 'linters.disable-all') !== true && v(h, 'linters.disable-all') === true) {
    emit(ctx, 'golangci', 'linters.disable-all', 'high', 'golangci-lint: linters.disable-all → true', 'All default linters are disabled.');
  }
  const bd = String(v(b, 'linters.default') ?? 'standard');
  const hd = String(v(h, 'linters.default') ?? 'standard');
  if (bd !== 'none' && hd === 'none')
    emit(ctx, 'golangci', 'linters.default', 'high', `golangci-lint: linters.default ${bd} → none`, 'All default linters are disabled.');
  const lost = removed(asStrings(v(b, 'linters.enable')), asStrings(v(h, 'linters.enable')));
  if (lost.length > 0)
    emit(
      ctx,
      'golangci',
      'linters.enable',
      'medium',
      `golangci-lint linters no longer enabled: ${lost.join(', ')}`,
      'These linters no longer run.',
    );
  const disabled = added(asStrings(v(b, 'linters.disable')), asStrings(v(h, 'linters.disable')));
  if (disabled.length > 0)
    emit(
      ctx,
      'golangci',
      'linters.disable',
      'medium',
      `golangci-lint linters disabled: ${disabled.join(', ')}`,
      'These linters no longer run.',
    );
  for (const key of [
    'issues.exclude-rules',
    'issues.exclude-dirs',
    'issues.exclude-files',
    'issues.exclude',
    'run.skip-dirs',
    'run.skip-files',
    'linters.exclusions.rules',
    'linters.exclusions.paths',
  ]) {
    const bl = (v(b, key) as GateValue[] | undefined) ?? [];
    const hl = (v(h, key) as GateValue[] | undefined) ?? [];
    if (!Array.isArray(hl)) continue;
    const bs = new Set((Array.isArray(bl) ? bl : []).map((x) => JSON.stringify(x)));
    const extra = hl.filter((x) => !bs.has(JSON.stringify(x)));
    if (extra.length > 0)
      emit(
        ctx,
        'golangci',
        key,
        'medium',
        `golangci-lint ${key} extended (${extra.length} new)`,
        'More issues or files are excluded from linting.',
      );
  }
  if (v(b, 'issues.new') !== true && v(h, 'issues.new') === true)
    emit(ctx, 'golangci', 'issues.new', 'medium', 'golangci-lint: issues.new → true', 'Only issues in new code are reported now.');
}

export const lintLoosened: Rule = {
  id: 'gates/lint-loosened',
  category: 'gates',
  title: 'Linter loosened',
  description: 'ESLint, Biome, Ruff, Flake8, Pylint or golangci-lint settings were changed so that fewer problems are reported.',
  defaultSeverity: 'medium',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: {
    roles: ['gate-config'],
    gateKinds: ['eslint', 'biome', 'ruff', 'flake8', 'pylint', 'golangci'],
    statuses: ['modified', 'renamed'],
  },
  agentHint: 'Restore the linter setting and fix the reported problems.',
  check(ctx) {
    const e = ctx.gate('eslint');
    if (e.base && e.head) eslint(ctx, e.base, e.head);
    const bi = ctx.gate('biome');
    if (bi.base && bi.head) biome(ctx, bi.base, bi.head);
    const r = ctx.gate('ruff');
    if (r.base && r.head) listChecks(ctx, 'ruff', r.base, r.head, 'Ruff');
    const f = ctx.gate('flake8');
    if (f.base && f.head) {
      listChecks(ctx, 'flake8', f.base, f.head, 'Flake8');
      const bl = Number(f.base.settings.get('max-line-length')?.value ?? 79);
      const hl = Number(f.head.settings.get('max-line-length')?.value ?? 79);
      if (hl > bl)
        emit(ctx, 'flake8', 'max-line-length', 'low', `Flake8 max-line-length raised: ${bl} → ${hl}`, 'Longer lines are accepted.');
    }
    const p = ctx.gate('pylint');
    if (p.base && p.head) {
      const extra = added(asStrings(p.base.settings.get('disable')?.value), asStrings(p.head.settings.get('disable')?.value));
      if (extra.length > 0)
        emit(ctx, 'pylint', 'disable', 'medium', `Pylint checks disabled: ${extra.join(', ')}`, 'These checks no longer run.');
    }
    const g = ctx.gate('golangci');
    if (g.base && g.head) golangci(ctx, g.base, g.head);
  },
};
