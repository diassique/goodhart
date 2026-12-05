Removing `noUncheckedIndexedAccess` is reported with high severity.

The flag is not part of `strict`, so removing it turns it off (default `false`). The key no longer exists in head,
so the finding points at the base line.
