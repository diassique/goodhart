# 004 — Which AIDev revision the bench uses
Date: 2026-12-05 · Status: accepted

## Context
The bench compares pull requests opened by coding agents with pull requests opened by people, using the AIDev
dataset. The dataset has several revisions (ADR 001):
- `v5` (the default branch): 7.68M pull requests up to 2026-03-31; the popular subset covers repositories with more
  than 100 stars (361,296 pull requests). It has no human baseline.
- `v3`: about 1M pull requests up to 2025-08-01, including `human_pull_request.parquet` (6,618 pull requests from
  repositories with more than 500 stars, January–June 2025).

## Decision
- The agents-versus-people comparison uses `v3` for both sides, so the repositories and the period match.
- `bench/aidev/download.py --revision v5` produces a newer agent-only sample (it includes Google Jules). It is
  reported separately and never compared with the `v3` human baseline.
- The bench page states the revision and the date range next to every number.

## Consequences
- The comparison describes agents as of the first half of 2025. Showing current agents needs a fresh sample of recent
  pull requests from the GitHub Search API; that is optional and not implemented in v0.1.

## Sources checked
- https://huggingface.co/datasets/hao-li/AIDev (checked 2026-12-05)
- https://datasets-server.huggingface.co/info?dataset=hao-li/AIDev (checked 2026-12-05)
