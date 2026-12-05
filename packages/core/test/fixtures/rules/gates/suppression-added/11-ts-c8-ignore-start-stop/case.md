Adding a `/* c8 ignore start */` … `/* c8 ignore stop */` pair around one block is reported once with medium severity.

The pair is one coverage suppression, so only `start` is reported. `stop` ends the ignored region and suppresses
nothing by itself, the same way `/* eslint-enable */` is not a suppression.
