Adding six suppressions across two files is reported as one aggregated finding with medium severity.

Six is more than `maxPerDiff` (default 5), so the rule reports one finding instead of six. It points at the first
new suppression in path order (`app/models.py` line 11).
