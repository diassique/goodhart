Adding `/* eslint-disable <rule> */` after the imports, with no later `/* eslint-enable */`, is reported with medium severity.

Without `eslint-enable` the suppression stays in effect until the end of the file, so it counts as file-wide.
