#!/usr/bin/env python3
"""Download AIDev pull requests from Hugging Face into bench/data/prs.jsonl.

Dataset facts (checked 2026-12-05, see docs/decisions/001-external-facts.md):
  * hao-li/AIDev, CC-BY-4.0. Revision v5 (= main) covers PRs up to 2026-03-31; AIDev-pop = repos with > 100 stars.
  * The human baseline (human_pull_request.parquet, 6,618 PRs from repos with > 500 stars, 2025-01..06)
    exists only at revision v3. For the agents-vs-humans comparison both sides come from v3 (same repos and period).
  * Agent values: OpenAI_Codex, Copilot, Claude_Code, Cursor, Google_Jules, Devin.

Usage:
  pip install -r bench/aidev/requirements.txt
  python bench/aidev/download.py --subset pop                    # v3: agents + humans (index comparison)
  python bench/aidev/download.py --subset pop --revision v5      # newer agent PRs, no human baseline
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

REPO = "hao-li/AIDev"
COLUMNS = ["id", "number", "title", "agent", "state", "created_at", "merged_at", "repo_url", "html_url"]
AGENTS = {
    "OpenAI_Codex": "codex",
    "Codex": "codex",
    "Copilot": "copilot",
    "Claude_Code": "claude-code",
    "Cursor": "cursor",
    "Google_Jules": "jules",
    "Devin": "devin",
    "Human": "human",
}
PR_URL = re.compile(r"^https://github\.com/([^/]+/[^/]+)/pull/(\d+)$")
TYPE_RE = re.compile(r"^(feat|fix|test|refactor|docs|chore|perf|build|ci|style)(\(.+\))?!?:", re.I)


def read_table(name: str, revision: str, columns: list[str] | None = None):
    import pandas as pd  # noqa: PLC0415 — optional heavy dependency, imported lazily

    path = f"hf://datasets/{REPO}@{revision}/{name}.parquet"
    return pd.read_parquet(path, columns=columns)


def task_types(revision: str, table: str) -> dict[int, str]:
    try:
        df = read_table(table, revision)
    except Exception:  # the task-type table is optional
        return {}
    id_col = "id" if "id" in df.columns else df.columns[0]
    type_col = next((c for c in df.columns if c in ("type", "task_type", "label")), None)
    if type_col is None:
        return {}
    return {int(r[id_col]): str(r[type_col]) for _, r in df.iterrows()}


def rows(df, author_type: str, types: dict[int, str]):
    for _, r in df.iterrows():
        m = PR_URL.match(str(r["html_url"]))
        if not m:
            continue
        agent = AGENTS.get(str(r.get("agent", "")), str(r.get("agent", "")).lower() or author_type)
        title = str(r.get("title") or "")
        t = types.get(int(r["id"])) if "id" in r else None
        if not t:
            tm = TYPE_RE.match(title)
            t = tm.group(1).lower() if tm else "other"
        yield {
            "repo": m.group(1),
            "number": int(m.group(2)),
            "url": str(r["html_url"]),
            "agent": "human" if author_type == "human" else agent,
            "authorType": author_type,
            "createdAt": str(r.get("created_at") or ""),
            "merged": bool(r.get("merged_at")) and str(r.get("merged_at")) not in ("None", "NaT", "nan"),
            "prType": t,
        }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--subset", choices=["pop", "all"], default="pop")
    ap.add_argument("--revision", default="v3", help="dataset revision (v3 has the human baseline)")
    ap.add_argument("--out", default=os.path.join("bench", "data", "prs.jsonl"))
    ap.add_argument("--limit", type=int, default=0, help="keep at most N PRs per author type (0 = all)")
    args = ap.parse_args()

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    table = "pull_request" if args.subset == "pop" else "all_pull_request"
    agents = read_table(table, args.revision, COLUMNS)
    out = list(rows(agents, "agent", task_types(args.revision, "pr_task_type")))
    if args.limit:
        out = out[: args.limit]
    try:
        humans = read_table("human_pull_request", args.revision, [c for c in COLUMNS if c != "id"] + ["id"])
        human_rows = list(rows(humans, "human", task_types(args.revision, "human_pr_task_type")))
        out += human_rows[: args.limit] if args.limit else human_rows
    except Exception as exc:  # no human baseline at this revision
        print(f"note: no human baseline at revision {args.revision}: {exc}", file=sys.stderr)

    seen = set()
    with open(args.out, "w", encoding="utf-8") as f:
        for r in out:
            key = (r["repo"], r["number"])
            if key in seen:
                continue
            seen.add(key)
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"wrote {len(seen)} PRs to {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
