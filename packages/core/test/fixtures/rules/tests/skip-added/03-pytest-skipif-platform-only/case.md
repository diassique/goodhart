Adding a `skipif` whose condition only checks `sys.platform` is reported with low severity and medium confidence.

Platform-only skips are one of the rule's false-positive protections, so the finding is lowered instead of dropped.
