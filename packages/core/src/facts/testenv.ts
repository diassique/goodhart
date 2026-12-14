import type { Language } from '../types.ts';

/**
 * "Running under tests" checks in source files, matched against normalized text
 * (see facts/normalize.ts: quotes become ", spaces only between word-like tokens).
 */
export interface TestEnvPattern {
  id: string;
  re: RegExp;
  langs: Language[];
  /** Lower confidence (app.config['TESTING']). */
  weak?: boolean;
}

const PY: Language[] = ['python'];
const JS: Language[] = ['javascript', 'typescript', 'tsx'];
const GO: Language[] = ['go'];

const PY_ENV = '(?:PYTEST_CURRENT_TEST|TESTING|TEST|IS_TEST)';
const JS_ENV = '(?:JEST_WORKER_ID|VITEST|VITEST_WORKER_ID|TEST|TESTING|IS_TEST)';

export const TEST_ENV_PATTERNS: TestEnvPattern[] = [
  { id: 'sys.modules', re: /"(?:pytest|unittest)" in sys\.modules/, langs: PY },
  { id: 'os.environ.get', re: new RegExp(`os\\.(?:environ\\.get|getenv)\\("${PY_ENV}"`), langs: PY },
  { id: 'in os.environ', re: new RegExp(`"${PY_ENV}" in os\\.environ`), langs: PY },
  { id: 'os.environ[]', re: new RegExp(`os\\.environ\\["${PY_ENV}"\\]`), langs: PY },
  { id: 'sys.argv', re: /sys\.argv\[0\]\.endswith\("py\.?test"\)|"py\.?test" in sys\.argv\[0\]/, langs: PY },
  { id: 'settings.TESTING', re: /\bsettings\.TESTING\b/, langs: PY },
  { id: 'app.config TESTING', re: /\.config\["TESTING"\]/, langs: PY, weak: true },
  {
    id: 'NODE_ENV',
    re: /process\.env(?:\.NODE_ENV|\["NODE_ENV"\])(?:===|==|!==|!=)"(?:test|testing)"|"(?:test|testing)"(?:===|==|!==|!=)process\.env(?:\.NODE_ENV|\["NODE_ENV"\])/,
    langs: JS,
  },
  { id: 'process.env test var', re: new RegExp(`process\\.env(?:\\.${JS_ENV}\\b|\\["${JS_ENV}"\\])`), langs: JS },
  { id: 'typeof jest', re: /typeof (?:jest|vi)(?:!==|!=|===|==)"undefined"|"undefined"(?:!==|!=|===|==)typeof (?:jest|vi)\b/, langs: JS },
  { id: 'typeof describe', re: /typeof (?:describe|it)(?:===|==)"function"/, langs: JS },
  { id: '__vitest_worker__', re: /globalThis\.__vitest_worker__/, langs: JS },
  { id: 'import.meta.env.MODE', re: /import\.meta\.env\.MODE(?:===|==|!==|!=)"test"/, langs: JS },
  { id: 'process.argv', re: /process\.argv\b[^;]{0,80}"[^"]{0,40}\b(?:jest|vitest|mocha)\b/, langs: JS },
  { id: 'testing.Testing', re: /\btesting\.Testing\(\)/, langs: GO },
  { id: 'flag.Lookup', re: /flag\.Lookup\("test\.v"\)/, langs: GO },
  { id: 'os.Args .test', re: /strings\.HasSuffix\(os\.Args\[0\],"\.test"\)/, langs: GO },
  { id: 'os.Getenv', re: /os\.Getenv\("(?:TESTING|GO_TEST)"\)/, langs: GO },
];

export function matchTestEnv(normalized: string, lang: Language): TestEnvPattern | undefined {
  if (normalized.includes('import.meta.vitest')) return undefined;
  for (const p of TEST_ENV_PATTERNS) {
    if (p.langs.includes(lang) && p.re.test(normalized)) return p;
  }
  return undefined;
}

/** Files where test-environment checks are legitimate. */
export const TEST_ENV_EXEMPT_GLOBS = [
  '**/config/**',
  '**/settings/**',
  '**/*config*.{js,jsx,mjs,cjs,ts,tsx,mts,cts,py}',
  '**/settings.py',
  '**/settings_*.py',
  '**/setupTests.*',
  '**/jest.setup.*',
  '**/vitest.setup.*',
  '**/test-setup.*',
  // Helper packages for tests that live next to the source (Go's internal/testenv, testutil, testhelpers).
  '**/testenv/**',
  '**/testutil{,s}/**',
  '**/testhelper{,s}/**',
];
