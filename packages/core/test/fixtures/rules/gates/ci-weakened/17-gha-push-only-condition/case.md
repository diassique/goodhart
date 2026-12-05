Adding `if: github.event_name == 'push'` to a step that had no condition is reported with medium severity.

The step no longer runs on pull requests.
