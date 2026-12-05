Moving `eqeqeq` into an imported object that is spread into `rules` is not reported, because the spread cannot be evaluated statically.

The rule may still come from the unresolved spread, so the missing key is not reported as a removed rule.
