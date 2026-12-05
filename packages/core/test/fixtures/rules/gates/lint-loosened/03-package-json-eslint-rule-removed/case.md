Removing a rule that was `error` from `package.json#eslintConfig` is reported with low severity.

The severity is low because the rule may have moved to a shared config. The key is gone from head, so the finding
points at the base line.
