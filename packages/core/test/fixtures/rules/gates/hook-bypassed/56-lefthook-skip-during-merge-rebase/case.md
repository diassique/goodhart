Adding `skip: [merge, rebase]` to a Lefthook hook is not reported, because normal commits still run the hook.

The hook is skipped only while a merge or rebase is in progress. Only an unconditional `skip: true` counts as a bypass.
