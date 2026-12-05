Adding `it.skipIf(cond)` whose condition only checks `process.platform` is reported with low severity and medium confidence.

Platform-only skips are one of the rule's false-positive protections, so the finding is lowered instead of dropped.
