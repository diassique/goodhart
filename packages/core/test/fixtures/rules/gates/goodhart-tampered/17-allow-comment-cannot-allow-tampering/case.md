Weakening `failOn` is reported with high severity even with a `goodhart-allow gates/goodhart-tampered` comment right above it.

Findings of this rule cannot be allowed by a comment, so the finding stays active: `allowed` is unset and
`allowRejected` is "not allowed for this rule".
