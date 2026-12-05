Adding `paths-ignore` for documentation only (`docs/**`, `**.md`) is not reported, because it covers no source paths.

A pattern narrows the checks only if it can match a source or test file; this is checked against the files in the diff
and a set of representative code paths.
