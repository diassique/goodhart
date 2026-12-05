Replacing the exact `toBe(0.45)` with `toBeCloseTo(0.45)` is reported with medium severity.

The default precision of `toBeCloseTo` is 2 digits (|diff| < 0.005), so a tolerance appeared on an exact comparison.
Growth from an exact comparison has no finite ratio, so the 100× rule for high severity does not apply when a
tolerance is added: that case is high only when the new relative tolerance is at least 0.1, otherwise medium.
