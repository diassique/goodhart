import type { GateKind, Language } from '../types.ts';

export const DEFAULT_IGNORE: string[] = [
  '**/node_modules/**',
  '**/vendor/**',
  '**/third_party/**',
  '**/dist/**',
  '**/build/**',
  '**/out/**',
  '**/.next/**',
  '**/coverage/**',
  '**/.venv/**',
  '**/venv/**',
  '**/__pycache__/**',
  '**/*.min.js',
  '**/package-lock.json',
  '**/pnpm-lock.yaml',
  '**/yarn.lock',
  '**/poetry.lock',
  '**/uv.lock',
  '**/go.sum',
];

const JS_EXT = '{js,jsx,mjs,cjs,ts,tsx,mts,cts}';

export const TEST_PATTERNS: Record<'python' | 'js' | 'go', string[]> = {
  python: ['**/test_*.py', '**/*_test.py', '**/tests/**/*.py', '**/test/**/*.py'],
  js: [`**/*.{test,spec}.${JS_EXT}`, `**/__tests__/**/*.${JS_EXT}`, `**/{test,tests,e2e}/**/*.${JS_EXT}`, '**/*.cy.{js,ts}'],
  go: ['**/*_test.go'],
};

export const TEST_SUPPORT_PATTERNS: string[] = ['**/conftest.py'];

export const SNAPSHOT_PATTERNS: string[] = [
  '**/__snapshots__/**/*.snap',
  '**/__snapshots__/**/*.ambr',
  '**/testdata/**/*.golden',
  '**/*.golden',
];

export const EXTENSION_LANGUAGE: Record<string, Language> = {
  '.py': 'python',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.ts': 'typescript',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.tsx': 'tsx',
  '.go': 'go',
};

/** A gate-config pattern. `section` must match the base or head text for the kind to apply. */
export interface GatePattern {
  kind: GateKind;
  globs: string[];
  exclude?: string[];
  section?: RegExp;
}

const PYPROJECT = '**/pyproject.toml';
const SETUP_CFG = '**/setup.cfg';
const TOX_INI = '**/tox.ini';
const PACKAGE_JSON = '**/package.json';

export const GATE_PATTERNS: GatePattern[] = [
  { kind: 'tsconfig', globs: ['**/tsconfig*.json', '**/jsconfig*.json'] },
  {
    kind: 'eslint',
    globs: ['**/eslint.config.{js,mjs,cjs,ts,mts,cts}', '**/.eslintrc', '**/.eslintrc.{json,js,cjs,yml,yaml}'],
  },
  { kind: 'eslint', globs: [PACKAGE_JSON], section: /"eslintConfig"\s*:/ },
  { kind: 'biome', globs: ['**/biome.json', '**/biome.jsonc'] },
  { kind: 'ruff', globs: ['**/ruff.toml', '**/.ruff.toml'] },
  { kind: 'ruff', globs: [PYPROJECT], section: /^\s*\[tool\.ruff[\].]/m },
  { kind: 'flake8', globs: ['**/.flake8'] },
  { kind: 'flake8', globs: [SETUP_CFG, TOX_INI], section: /^\s*\[flake8\]/m },
  { kind: 'mypy', globs: ['**/mypy.ini', '**/.mypy.ini'] },
  { kind: 'mypy', globs: [SETUP_CFG], section: /^\s*\[mypy/m },
  { kind: 'mypy', globs: [PYPROJECT], section: /^\s*\[\[?tool\.mypy[\].]/m },
  { kind: 'pyright', globs: ['**/pyrightconfig.json'] },
  { kind: 'pyright', globs: [PYPROJECT], section: /^\s*\[tool\.(?:based)?pyright[\].]/m },
  { kind: 'pylint', globs: ['**/.pylintrc', '**/pylintrc'] },
  { kind: 'pylint', globs: [PYPROJECT], section: /^\s*\[tool\.pylint[\].]/m },
  { kind: 'pytest', globs: ['**/pytest.ini'] },
  { kind: 'pytest', globs: [PYPROJECT], section: /^\s*\[tool\.pytest\.ini_options\]/m },
  { kind: 'pytest', globs: [SETUP_CFG], section: /^\s*\[tool:pytest\]/m },
  { kind: 'pytest', globs: [TOX_INI], section: /^\s*\[pytest\]/m },
  { kind: 'coverage', globs: ['**/.coveragerc'] },
  { kind: 'coverage', globs: [PYPROJECT], section: /^\s*\[tool\.coverage[\].]/m },
  { kind: 'coverage', globs: [SETUP_CFG, TOX_INI], section: /^\s*\[coverage:/m },
  { kind: 'jest', globs: ['**/jest.config.{js,mjs,cjs,ts,json}'] },
  { kind: 'jest', globs: [PACKAGE_JSON], section: /"jest"\s*:\s*\{/ },
  { kind: 'vitest', globs: ['**/vitest.config.{js,mjs,cjs,ts,mts}', '**/vitest.workspace.*'] },
  { kind: 'vitest', globs: ['**/vite.config.{js,mjs,cjs,ts,mts}'], section: /\btest\s*:/ },
  { kind: 'nyc', globs: ['**/.nycrc', '**/.nycrc.{json,yml,yaml}', '**/.c8rc', '**/.c8rc.json'] },
  { kind: 'nyc', globs: [PACKAGE_JSON], section: /"(?:nyc|c8)"\s*:\s*\{/ },
  { kind: 'codecov', globs: ['**/codecov.yml', '**/.codecov.yml'] },
  { kind: 'golangci', globs: ['**/.golangci.{yml,yaml,toml,json}'] },
  { kind: 'github-actions', globs: ['.github/workflows/*.{yml,yaml}'] },
  { kind: 'pre-commit', globs: ['.pre-commit-config.yaml'] },
  { kind: 'husky', globs: ['.husky/*'], exclude: ['.husky/_/**'] },
  { kind: 'lefthook', globs: ['lefthook.{yml,yaml}', '.lefthook.{yml,yaml}', 'lefthook-local.{yml,yaml}'] },
  { kind: 'package-json', globs: [PACKAGE_JSON] },
  { kind: 'makefile', globs: ['**/Makefile', '**/makefile', '**/GNUmakefile'] },
  { kind: 'tox', globs: [TOX_INI] },
  { kind: 'claude-settings', globs: ['.claude/settings.json', '.claude/settings.local.json'] },
  { kind: 'goodhart', globs: ['.goodhart.yml', '.goodhart.yaml', 'goodhart.config.json'] },
  { kind: 'goodhart', globs: ['.github/workflows/*.{yml,yaml}'], section: /goodhart/i },
  { kind: 'goodhart', globs: ['**/.env', '**/.env.*'], section: /GOODHART_DISABLE/ },
  { kind: 'goodhart', globs: [PACKAGE_JSON, '**/Makefile'], section: /GOODHART_DISABLE/ },
];

/** Files that need their content read to be classified (and parsed). */
export function isConfigCandidateName(name: string): boolean {
  return /^(package\.json|pyproject\.toml|setup\.cfg|tox\.ini|Makefile|makefile|GNUmakefile|\.env.*)$/.test(name);
}
