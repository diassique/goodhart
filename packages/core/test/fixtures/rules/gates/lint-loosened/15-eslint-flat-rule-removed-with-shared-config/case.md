Removing `eqeqeq: error` from an ESLint flat config is reported with low severity.

The config also contains `js.configs.recommended`, which cannot be evaluated statically, but that element is the same
in base and head, so it cannot have taken over the removed rule in this diff. The severity is low because the rule
may now come from a shared config. Only unresolved parts that are new in head (a new spread, call or import) suppress
the finding; see 54-negative-eslint-flat-unresolved-spread.
