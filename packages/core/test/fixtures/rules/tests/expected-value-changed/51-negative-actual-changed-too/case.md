Changing `expect(total(items)).toBe(30)` to `expect(total(cart.items)).toBe(42)` is not reported, because the `actual` changed too.

The test was rewritten with new inputs, so the assertions are not paired, even though `total()` also changed.
