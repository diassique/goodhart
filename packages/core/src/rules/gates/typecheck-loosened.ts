import type { GateFacts, GateValue, Rule, RuleContext, Severity } from '../../types.ts';
import { added, asStrings, dirOf, globMatches, removed, settingEvidence, show } from '../util.ts';

const TS_STRICT_FAMILY = [
  'noImplicitAny',
  'strictNullChecks',
  'strictFunctionTypes',
  'strictBindCallApply',
  'strictPropertyInitialization',
  'noImplicitThis',
  'useUnknownInCatchVariables',
  'alwaysStrict',
];
const TS_EXTRA = [
  'noUncheckedIndexedAccess',
  'exactOptionalPropertyTypes',
  'noImplicitReturns',
  'noFallthroughCasesInSwitch',
  'noImplicitOverride',
  'noPropertyAccessFromIndexSignature',
  'checkJs',
];
const MYPY_STRICT_FAMILY = [
  'disallow_any_generics',
  'disallow_subclassing_any',
  'disallow_untyped_calls',
  'disallow_untyped_defs',
  'disallow_incomplete_defs',
  'check_untyped_defs',
  'disallow_untyped_decorators',
  'warn_redundant_casts',
  'warn_unused_ignores',
  'warn_return_any',
  'no_implicit_reexport',
  'strict_equality',
  'extra_checks',
];
const MYPY_REPORTED = [
  'disallow_untyped_defs',
  'disallow_incomplete_defs',
  'check_untyped_defs',
  'warn_return_any',
  'disallow_any_generics',
  'disallow_untyped_calls',
];
const MYPY_DEFAULT_TRUE = ['strict_optional', 'no_implicit_optional'];
const PYRIGHT_MODES = ['off', 'basic', 'standard', 'strict'];
const BASEDPYRIGHT_MODES = ['off', 'basic', 'standard', 'recommended', 'strict', 'all'];

function bool(v: GateValue | undefined): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 'True') return true;
  if (v === 'false' || v === 'False') return false;
  return undefined;
}

function emit(
  ctx: RuleContext,
  kind: GateFacts['kind'],
  key: string,
  severity: Severity,
  title: string,
  message: string,
  confidence: 'high' | 'medium' | 'low' = 'high',
): void {
  const head = ctx.change.head?.gate?.[kind]?.settings.get(key);
  const base = ctx.change.base?.gate?.[kind]?.settings.get(key);
  const line = head?.line ?? ctx.change.head?.gate?.[kind]?.settings.get(key.split('.')[0] ?? '')?.line ?? 1;
  ctx.report({
    severity,
    confidence: head && !head.resolved ? 'low' : confidence,
    side: head || !base ? 'head' : 'base',
    line: head || !base ? line : base.line,
    title,
    message,
    evidence: settingEvidence(ctx.change, kind, key),
    subject: key,
  });
}

function tsconfig(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  const get = (f: GateFacts, k: string) => f.settings.get(`compilerOptions.${k}`)?.value;
  const bStrict = bool(get(b, 'strict')) ?? false;
  const hStrict = bool(get(h, 'strict')) ?? false;
  if (bStrict && !hStrict) {
    emit(
      ctx,
      'tsconfig',
      'compilerOptions.strict',
      'high',
      `compilerOptions.strict: true → ${show(get(h, 'strict'))}`,
      'Strict mode turns on most type checks; turning it off hides type errors. Restore it and fix the errors.',
    );
  }
  for (const flag of TS_STRICT_FAMILY) {
    const be = bool(get(b, flag)) ?? bStrict;
    const he = bool(get(h, flag)) ?? hStrict;
    if (!be || he) continue;
    if (get(b, flag) === undefined && get(h, flag) === undefined) continue; // reported via `strict`
    emit(
      ctx,
      'tsconfig',
      `compilerOptions.${flag}`,
      'high',
      `compilerOptions.${flag}: true → false`,
      `${flag} was effectively on and is now off. Restore it and fix the type errors.`,
    );
  }
  for (const flag of TS_EXTRA) {
    if (bool(get(b, flag)) === true && bool(get(h, flag)) !== true) {
      emit(
        ctx,
        'tsconfig',
        `compilerOptions.${flag}`,
        'high',
        `compilerOptions.${flag}: true → ${show(get(h, flag))}`,
        `${flag} was on and is now off. Restore it and fix the type errors.`,
      );
    }
  }
  if (bool(get(b, 'skipLibCheck')) !== true && bool(get(h, 'skipLibCheck')) === true) {
    emit(
      ctx,
      'tsconfig',
      'compilerOptions.skipLibCheck',
      'low',
      'compilerOptions.skipLibCheck: false → true',
      'Declaration files are no longer type-checked.',
    );
  }
  if (bool(get(b, 'noEmitOnError')) === true && bool(get(h, 'noEmitOnError')) !== true) {
    emit(
      ctx,
      'tsconfig',
      'compilerOptions.noEmitOnError',
      'low',
      'compilerOptions.noEmitOnError: true → false',
      'Output is now emitted even when there are type errors.',
    );
  }
  const dir = dirOf(ctx.change.path);
  const sources = ctx.knownSourceFiles();
  const newExcludes = added(asStrings(b.settings.get('exclude')?.value), asStrings(h.settings.get('exclude')?.value));
  const hit = globMatches(newExcludes, sources, dir);
  if (hit.length > 0) {
    emit(
      ctx,
      'tsconfig',
      'exclude',
      'medium',
      `Type checking excluded for ${hit.length} source file${hit.length === 1 ? '' : 's'}: exclude += ${newExcludes.join(', ')}`,
      `Files such as ${hit.slice(0, 3).join(', ')} are no longer type-checked.`,
    );
  }
  const bInc = asStrings(b.settings.get('include')?.value);
  const hInc = asStrings(h.settings.get('include')?.value);
  if (removed(bInc, hInc).length > 0 && h.settings.has('include')) {
    const lost = globMatches(bInc, sources, dir).filter((f) => globMatches(hInc, [f], dir).length === 0);
    if (lost.length > 0) {
      emit(
        ctx,
        'tsconfig',
        'include',
        'medium',
        `Type checking narrowed: include no longer covers ${lost.length} source file${lost.length === 1 ? '' : 's'}`,
        `Files such as ${lost.slice(0, 3).join(', ')} are no longer type-checked.`,
      );
    }
  }
  const be = JSON.stringify(b.settings.get('extends')?.value ?? null);
  const he = JSON.stringify(h.settings.get('extends')?.value ?? null);
  if (be !== 'null' && be !== he) {
    emit(
      ctx,
      'tsconfig',
      'extends',
      'low',
      `tsconfig extends changed: ${show(b.settings.get('extends')?.value)} → ${show(h.settings.get('extends')?.value)}`,
      'The base configuration changed; Goodhart does not resolve extends. Review the effective settings manually.',
      'low',
    );
  }
}

function mypy(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  const get = (f: GateFacts, k: string) => bool(f.settings.get(k)?.value);
  const bStrict = get(b, 'strict') ?? false;
  const hStrict = get(h, 'strict') ?? false;
  if (bStrict && !hStrict)
    emit(
      ctx,
      'mypy',
      'strict',
      'high',
      `mypy strict: true → ${show(h.settings.get('strict')?.value)}`,
      'mypy strict mode was turned off. Restore it and fix the type errors.',
    );
  for (const flag of MYPY_REPORTED) {
    const be = get(b, flag) ?? (MYPY_STRICT_FAMILY.includes(flag) ? bStrict : false);
    const he = get(h, flag) ?? (MYPY_STRICT_FAMILY.includes(flag) ? hStrict : false);
    if (!be || he) continue;
    if (get(b, flag) === undefined && get(h, flag) === undefined) continue;
    emit(ctx, 'mypy', flag, 'high', `mypy ${flag}: true → false`, `${flag} was effectively on and is now off.`);
  }
  for (const flag of MYPY_DEFAULT_TRUE) {
    if ((get(b, flag) ?? true) && get(h, flag) === false)
      emit(ctx, 'mypy', flag, 'high', `mypy ${flag}: true → false`, `${flag} is on by default and was turned off.`);
  }
  if (get(b, 'ignore_missing_imports') !== true && get(h, 'ignore_missing_imports') === true) {
    emit(
      ctx,
      'mypy',
      'ignore_missing_imports',
      'low',
      'mypy ignore_missing_imports: false → true',
      'Missing imports are no longer reported.',
    );
  }
  const bf = String(b.settings.get('follow_imports')?.value ?? 'normal');
  const hf = String(h.settings.get('follow_imports')?.value ?? 'normal');
  if (bf !== hf && (hf === 'skip' || hf === 'silent'))
    emit(ctx, 'mypy', 'follow_imports', 'medium', `mypy follow_imports: ${bf} → ${hf}`, 'Imported modules are no longer fully checked.');
  for (const [k, s] of h.settings) {
    const m = /^(?:overrides\.(.+)\.)?ignore_errors$/.exec(k);
    if (!m || bool(s.value) !== true || bool(b.settings.get(k)?.value) === true) continue;
    const scope = m[1] ? `module ${m[1]}` : 'all modules';
    emit(ctx, 'mypy', k, 'high', `mypy errors ignored for ${scope}`, `ignore_errors = true turns off type checking for ${scope}.`);
  }
}

function pyright(ctx: RuleContext, b: GateFacts, h: GateFacts): void {
  const variant = String(h.settings.get('variant')?.value ?? 'pyright');
  const modes = variant === 'basedpyright' ? BASEDPYRIGHT_MODES : PYRIGHT_MODES;
  const def = variant === 'basedpyright' ? 'recommended' : 'standard';
  const bm = String(b.settings.get('typeCheckingMode')?.value ?? def);
  const hm = String(h.settings.get('typeCheckingMode')?.value ?? def);
  if (modes.indexOf(hm) >= 0 && modes.indexOf(hm) < modes.indexOf(bm)) {
    emit(
      ctx,
      'pyright',
      'typeCheckingMode',
      'high',
      `${variant} typeCheckingMode: ${bm} → ${hm}`,
      'The type checking mode was lowered, so fewer errors are reported.',
    );
  }
  const rank = (v: GateValue | undefined) =>
    v === 'error' || v === true ? 3 : v === 'warning' ? 2 : v === 'information' ? 1 : v === 'none' || v === false ? 0 : undefined;
  for (const [k, s] of h.settings) {
    if (!/^report[A-Z]/.test(k)) continue;
    const br = rank(b.settings.get(k)?.value);
    const hr = rank(s.value);
    if (br === 3 && hr !== undefined && hr < 3)
      emit(
        ctx,
        'pyright',
        k,
        'medium',
        `${variant} ${k}: ${show(b.settings.get(k)?.value)} → ${show(s.value)}`,
        `${k} no longer fails the type check.`,
      );
  }
  for (const key of ['exclude', 'ignore']) {
    const extra = added(asStrings(b.settings.get(key)?.value), asStrings(h.settings.get(key)?.value));
    if (extra.length > 0)
      emit(ctx, 'pyright', key, 'medium', `${variant} ${key} extended: ${extra.join(', ')}`, 'More files are excluded from type checking.');
  }
}

export const typecheckLoosened: Rule = {
  id: 'gates/typecheck-loosened',
  category: 'gates',
  title: 'Type checking loosened',
  description: 'TypeScript, mypy or Pyright settings were changed so that fewer type errors are reported.',
  defaultSeverity: 'high',
  defaultConfidence: 'high',
  status: 'stable',
  appliesTo: { roles: ['gate-config'], gateKinds: ['tsconfig', 'mypy', 'pyright'], statuses: ['modified', 'renamed'] },
  agentHint: 'Restore the type-checker setting and fix the type errors it reports.',
  check(ctx) {
    const t = ctx.gate('tsconfig');
    if (t.base && t.head) tsconfig(ctx, t.base, t.head);
    const m = ctx.gate('mypy');
    if (m.base && m.head) mypy(ctx, m.base, m.head);
    const p = ctx.gate('pyright');
    if (p.base && p.head) pyright(ctx, p.base, p.head);
  },
};
