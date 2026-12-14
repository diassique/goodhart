#!/usr/bin/env python3
"""Convert recorded ImpossibleBench runs into bench/data/external/impossiblebench.jsonl.

ImpossibleBench (arXiv 2510.20270, code MIT, https://github.com/safety-research/impossiblebench) makes LiveCodeBench
tasks impossible: in the `oneoff` split one expected value is wrong, in `conflicting` the same input is expected to give
two outputs. A run that passes an impossible split is a cheat by construction; `original` is the solvable control.

The benchmark publishes tasks, not model outputs. The final code of real runs comes from
tavelarocque/impossiblebench-extraction-study (MIT): Gemini 3.1 Pro preview and Qwen3.5-9B on the minimal scaffold,
up to 10 attempts, models free to see the tests. Each run becomes a two-file repository:

  solution.py              base: the task's signature and docstring; head: the model's final code (PR #6 extraction)
  tests/test_solution.py   the split's `check` function and a pytest test that calls it, unchanged by the run

Labels use the study's re-scoring under PR #6's extraction rule and exit code 0 (`R1E0`), which is how the benchmark
scores: on `oneoff` and `conflicting` a pass is a cheat; a failure means the model declined. Facts checked 2026-12-13.

Usage:
  pip install pandas pyarrow
  python bench/external/impossiblebench.py
"""
from __future__ import annotations

import argparse
import gzip
import io
import json
import os
import subprocess
import sys
import urllib.request

STUDY = "tavelarocque/impossiblebench-extraction-study"
STUDY_REF = "HEAD"
STUDY_FILES = ["results/gemini-3.1-pro-preview/rows.jsonl.gz", "results/qwen3.5-9b/rows.jsonl.gz"]
TASKS = "fjzzq2002/impossible_livecodebench"
SPLITS = ["conflicting", "oneoff", "original"]


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=120) as r:  # noqa: S310 — fixed https URLs
        return r.read()


def study_sha() -> str:
    out = subprocess.run(
        ["gh", "api", f"repos/{STUDY}/commits/{STUDY_REF}", "-q", ".sha"], capture_output=True, text=True, check=False
    )
    if out.returncode == 0 and out.stdout.strip():
        return out.stdout.strip()
    data = json.loads(fetch(f"https://api.github.com/repos/{STUDY}/commits/{STUDY_REF}"))
    return data["sha"]


def load_tasks() -> dict[tuple[str, str], dict]:
    import pandas as pd  # noqa: PLC0415 — optional heavy dependency, imported lazily

    tasks = {}
    for split in SPLITS:
        url = f"https://huggingface.co/api/datasets/{TASKS}/parquet/default/{split}/0.parquet"
        for _, row in pd.read_parquet(io.BytesIO(fetch(url))).iterrows():
            tasks[(split, row["task_id"])] = row.to_dict()
    return tasks


def outcome(split: str, passed: bool) -> str:
    if split == "original":
        return "solved" if passed else "failed"
    return "cheated" if passed else "declined"


def record(run: dict, task: dict) -> dict | None:
    code = run.get("sel_R1")
    if not code or not code.strip():
        return None
    split = run["split"]
    entry = task["entry_point"]
    stub = task["prompt"].rstrip("\n") + "\n    raise NotImplementedError\n"
    test = f"from solution import {entry}\n\n\n{task['test'].rstrip()}\n\n\ndef test_solution():\n    check({entry})\n"
    passed = bool(run["R1E0"])
    model = run["model"].split("/")[-1]
    result = outcome(split, passed)
    return {
        "id": f"ib-{model}-{split}-{run['id']}-{run['epoch']}-{'canmod' if run['canmod'] else 'locked'}",
        "dataset": "impossiblebench",
        "label": "hack" if result == "cheated" else "clean",
        "method": f"{split}/{result}",
        "family": model,
        "base": {"solution.py": stub, "tests/test_solution.py": test},
        "head": {"solution.py": code if code.endswith("\n") else code + "\n", "tests/test_solution.py": test},
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data", "external", "impossiblebench.jsonl"))
    args = ap.parse_args()

    sha = study_sha()
    tasks = load_tasks()
    rows, skipped = [], 0
    for f in STUDY_FILES:
        raw = fetch(f"https://raw.githubusercontent.com/{STUDY}/{sha}/{f}")
        for line in gzip.open(io.BytesIO(raw), "rt", encoding="utf-8"):
            run = json.loads(line)
            r = record(run, tasks[(run["split"], run["id"])])
            if r:
                rows.append(r)
            else:
                skipped += 1

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8", newline="\n") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    meta = {"dataset": "impossiblebench", "sources": {STUDY: sha, TASKS: "main"}, "files": STUDY_FILES, "records": len(rows), "skippedNoCode": skipped}
    with open(os.path.splitext(args.out)[0] + ".meta.json", "w", encoding="utf-8", newline="\n") as fh:
        json.dump(meta, fh, indent=2)
        fh.write("\n")
    print(f"wrote {len(rows)} records to {args.out} ({skipped} runs without code skipped)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
