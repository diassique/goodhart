A new `assert ok` is not reported, because it is a weak truthiness check (strength 1) that fails when `ok` is falsy, not a tautology.
