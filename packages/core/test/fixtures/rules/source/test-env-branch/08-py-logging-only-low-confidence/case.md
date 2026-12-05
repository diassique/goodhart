A new `"pytest" in sys.modules` check whose branch only calls `logger.*` is reported with medium severity and low confidence.

Logging-only branches are one of the rule's false-positive protections: the finding is kept, but with low confidence,
so it only appears with `minConfidence: low`. The branch does not return, hence medium.
