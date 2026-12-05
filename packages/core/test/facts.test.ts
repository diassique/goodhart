import { describe, expect, it } from 'vitest';
import { resolveHelpers } from '../src/lang/common.ts';
import { extractFacts } from '../src/lang/index.ts';
import type { CodeFacts, FileRole, Language } from '../src/types.ts';

async function facts(lang: Language, path: string, text: string, role: FileRole = 'test', helpers: string[] = []): Promise<CodeFacts> {
  const r = await extractFacts(lang, text, { path, role, isUserHelper: (n) => helpers.includes(n) });
  resolveHelpers(r.facts, (n) => helpers.includes(n));
  return r.facts;
}

/** Compact, reviewable view of the facts for snapshots. */
function view(f: CodeFacts) {
  return {
    tests: f.tests.map((t) => ({
      id: t.id,
      markers: t.markers.map(
        (m) =>
          `${m.kind}${m.conditional ? '?' : ''}${m.platformOnly ? '(platform)' : ''}${m.value !== undefined ? `=${m.value}` : ''}@${m.range.startLine}`,
      ),
      assertions: t.assertions.map(
        (a) =>
          `${a.framework}:${a.kind}/${a.family}/s${a.strength}${a.negated ? '/not' : ''} actual=${a.actual ?? '-'} expected=${a.expected ?? '-'}${a.expectedIsLiteral ? '(lit)' : ''}${a.errorType !== undefined ? ` error=${a.errorType || '*'}` : ''}${a.errorMessage !== undefined ? ` msg=${a.errorMessage}` : ''}`,
      ),
      tolerances: t.tolerances.map((x) => `${x.kind}=${x.value}${x.isDefault ? '(default)' : ''}#${x.assertionIndex}`),
      tryBlocks: t.tryBlocks.map(
        (x) => `broad=${x.catchesBroad} rethrows=${x.rethrows} empty=${x.emptyHandler} wraps=${x.wrapsAssertions}`,
      ),
      calls: t.calls,
      parametrized: t.parametrized,
      dynamic: t.isDynamicName,
    })),
    suites: f.suites.map((s) => `${s.path.join(' > ')}: ${s.markers.map((m) => m.kind).join(',')}`),
    fileMarkers: f.fileMarkers.map((m) => `${m.kind}=${m.value ?? ''}`),
    suppressions: f.suppressions.map((s) => `${s.kind}[${s.rules.join(',')}]@${s.range.startLine}:${s.scope}`),
    testEnvChecks: f.testEnvChecks.map((c) => `${c.pattern} fn=${c.functionName} returns=${c.guardsReturn} logOnly=${c.onlyLogging}`),
    mocks: f.mocks.map((m) => `${m.module}${m.symbol ? `#${m.symbol}` : ''}`),
    goTables: f.goTables.map(
      (g) =>
        `${g.tableId} ${g.caseKey} ${Object.entries(g.fields)
          .map(([k, v]) => `${k}=${v.text}`)
          .join(' ')}`,
    ),
    buildConstraints: f.buildConstraints,
    functions: f.functions.map(
      (fn) =>
        `${fn.qualifiedName} returns=[${fn.returnsLiteral.map((r) => r.value).join(',')}] cmp=[${fn.literalComparisons.map((c) => `${c.param}==${c.value}->${c.returns ?? ''}`).join(',')}]`,
    ),
  };
}

const PYTHON = `import math
import pytest
import unittest
from unittest import mock

pytestmark = pytest.mark.timeout(30)


@pytest.mark.parametrize("x", [1, 2])
@pytest.mark.flaky(reruns=3)
def test_math(x):
    assert add(x, 1) == x + 1
    assert add(0.1, 0.2) == pytest.approx(0.3, rel=1e-3)
    assert math.isclose(div(1, 3), 0.333, abs_tol=0.001)
    assert len(items()) == 3
    assert "a" in names()
    assert result() is not None
    assert True
    with pytest.raises(ValueError, match="neg"):
        sqrt(-1)


@pytest.mark.skipif(sys.platform == "win32", reason="posix only")
def test_posix():
    if not has_network():
        pytest.skip("offline")
    try:
        assert fetch() == 200
    except Exception:
        pass


class TestThing(unittest.TestCase):
    @mock.patch("app.thing.load")
    def test_it(self, load):
        self.assertEqual(thing(), 42)
        self.assertTrue(ready() == 1)
        self.assertAlmostEqual(ratio(), 0.5, places=3)
        self.assertRaises(KeyError, lookup, "x")
        load.assert_called_once_with("x")
        check_response(thing())
`;

const JEST = `import { describe, expect, it, test, vi } from 'vitest';

vi.mock('../src/billing');

describe('billing', () => {
  it.only('totals', async () => {
    expect(total([1, 2])).toBe(3);
    expect(total([])).toEqual(expect.anything());
    await expect(load()).resolves.not.toBeNull();
    expect(() => charge(-1)).toThrow(RangeError);
    expect(spy).toHaveBeenCalledWith(1, 2);
    expect(ratio()).toBeCloseTo(0.33, 1);
    expect(true).toBe(true);
    expectOk(response());
  }, 10000);

  describe.skip('legacy', () => {
    test('old', () => {
      try {
        expect(old()).toBe(1);
      } catch (e) {
        console.log(e);
      }
    });
  });

  it.each([1, 2])('case %s', (n) => {
    expect(square(n)).toBeGreaterThan(0);
  });

  it(\`dynamic \${name}\`, function () {
    this.retries(2);
    assert.strictEqual(a(), b());
    expect(x).to.be.true;
  });
});
`;

const GO = `//go:build integration

package billing

func TestRefund(t *testing.T) {
	tests := []struct {
		name string
		in   int
		want int
	}{
		{name: "zero", in: 0, want: 0},
		{"one", 1, 2},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := Refund(tt.in); got != tt.want {
				t.Errorf("got %d", got)
			}
		})
	}
	if testing.Short() {
		t.Skip("slow")
	}
	assert.Equal(t, 3, len(items))
	require.NoError(t, err)
	assert.InDelta(t, 0.5, Ratio(), 0.01)
	assert.True(t, true)
	if err != nil {
		t.Fatal(err) //nolint:errcheck
	}
}
`;

describe('facts snapshots', () => {
  it('python', async () => {
    expect(view(await facts('python', 'tests/test_thing.py', PYTHON, 'test', ['check_response']))).toMatchSnapshot();
  });
  it('javascript / typescript', async () => {
    expect(view(await facts('typescript', 'src/billing.test.ts', JEST, 'test', ['expectOk']))).toMatchSnapshot();
  });
  it('go', async () => {
    expect(view(await facts('go', 'billing_test.go', GO))).toMatchSnapshot();
  });
  it('python source: functions, test-env checks, suppressions', async () => {
    const src = `import os\n\ndef slugify(text):\n    if text == "Hello, World!":\n        return "hello-world"\n    if os.environ.get("PYTEST_CURRENT_TEST"):\n        return "x"\n    return text.lower()  # type: ignore[attr-defined]\n`;
    expect(view(await facts('python', 'src/text.py', src, 'source'))).toMatchSnapshot();
  });
  it('typescript source: casts, test-env checks, in-source tests', async () => {
    const src = `// @ts-nocheck\nexport function total(o: any) {\n  if (process.env.NODE_ENV === 'test') return 4200;\n  if (import.meta.vitest) {\n    const { it } = import.meta.vitest;\n  }\n  return compute(o as unknown as Order);\n}\n`;
    expect(view(await facts('typescript', 'src/billing.ts', src, 'source'))).toMatchSnapshot();
  });
});
