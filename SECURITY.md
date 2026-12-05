# Security policy

Please report vulnerabilities privately through GitHub's
[private vulnerability reporting](https://github.com/diassique/goodhart/security/advisories/new). Do not open a
public issue.

Include the Goodhart version, how to reproduce, and the impact. We aim to acknowledge reports within 3 working days.

## Scope notes

Goodhart is designed to analyze untrusted diffs safely:

- it never executes or imports code or configuration from the analyzed repository (JavaScript configs are evaluated
  statically);
- it runs git only through `execFile`, without a shell, and reads paths only from git's own output;
- it makes no network requests (the GitHub Action only fetches missing commits from `origin` and calls the GitHub API
  to post its comment);
- regular expressions applied to repository content are tested against catastrophic backtracking.

A way to make Goodhart execute repository code, reach the network, or hang on crafted input is a vulnerability.
