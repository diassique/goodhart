Removing `strict: true` from tsconfig is reported with high severity.

An absent key means the tool default (`false`), so this is `true → (unset)`. The finding points at the base line
because the key is gone from head.
