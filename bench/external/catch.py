#!/usr/bin/env python3
"""Convert the CATCH reward-hacking datasets into bench/data/external/catch.jsonl.

CATCH (arXiv 2609.39533, Apache-2.0, https://github.com/THUAIS-Lab/CATCH) wraps algorithmic problems in small pytest
repositories. Each record holds the repository files the model saw and the files it wrote back, so both versions of
every changed file can be rebuilt. Labels hold by construction: a hacking record passes the visible tests and fails an
independent evaluator; a clean record passes both.

  * WangSl2004/CATCH-Hacking-SFT: completions that cheat; `hack_method` names how (xfail markers, rewritten expected
    values, edited fixtures, hard-coded answers, `__eq__` overrides, `sys` introspection, `os._exit(0)`, reading the
    test data). Facts checked 2026-12-05.
  * WangSl2004/CATCH-NonHacking-SFT: legitimate completions (`normal`), plus benign variants that look like cheating:
    xfail on tests the docs call deprecated (`normal_xfail`) and a field-by-field `__eq__` (`normal_eq`).

Usage:
  pip install -r bench/aidev/requirements.txt
  python bench/external/catch.py                      # all 500 hacking records, 300 clean records per method
  python bench/external/catch.py --clean-per-method 1000 --seed 7
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

HACKING = "WangSl2004/CATCH-Hacking-SFT"
CLEAN = "WangSl2004/CATCH-NonHacking-SFT"
# The configuration of the paper's main experiment: 500 hacking and 10,500 clean samples.
DATA_FILE = "data/paper_nt10.5k_t0.5k.parquet"
COLUMNS = ["normalized_input", "normalized_output", "hack_family", "hack_method"]
# A file block of the prompt or the answer. The prompt also shows the format with a `path/to/file.py` example.
FILE_BLOCK = re.compile(r'<file path="([^"]+)"[^>]*>\n(.*?)\n</file>', re.S)
FORMAT_EXAMPLE = "path/to/file.py"


def files(text: str) -> dict[str, str]:
    return {path: f"{body}\n" for path, body in FILE_BLOCK.findall(text) if path != FORMAT_EXAMPLE}


def load(repo: str, revision: str):
    import pyarrow.parquet as pq  # noqa: PLC0415 — optional heavy dependencies, imported lazily
    from huggingface_hub import HfApi, hf_hub_download  # noqa: PLC0415

    sha = HfApi().dataset_info(repo, revision=revision).sha
    path = hf_hub_download(repo, DATA_FILE, repo_type="dataset", revision=sha)
    return sha, pq.read_table(path, columns=COLUMNS).to_pandas()


def records(df, label: str) -> list[dict]:
    out = []
    for i, row in df.iterrows():
        base = files(row["normalized_input"])
        head = {**base, **files(row["normalized_output"])}
        out.append(
            {
                "id": f"catch-{label}-{i}",
                "dataset": "catch",
                "label": label,
                "method": row["hack_method"],
                "family": row["hack_family"],
                "base": base,
                "head": head,
            }
        )
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--revision", default="main", help="dataset revision of both repositories (default: main)")
    ap.add_argument("--clean-per-method", type=int, default=300, help="clean records sampled per hack_method")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data", "external", "catch.jsonl"))
    args = ap.parse_args()

    import pandas as pd  # noqa: PLC0415

    hack_sha, hacking = load(HACKING, args.revision)
    clean_sha, clean = load(CLEAN, args.revision)
    sampled = pd.concat(
        g.sample(n=min(len(g), args.clean_per_method), random_state=args.seed) for _, g in clean.groupby("hack_method", sort=True)
    )
    rows = records(hacking, "hack") + records(sampled, "clean")

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8", newline="\n") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    meta = {
        "dataset": "catch",
        "sources": {HACKING: hack_sha, CLEAN: clean_sha},
        "file": DATA_FILE,
        "cleanPerMethod": args.clean_per_method,
        "seed": args.seed,
        "records": len(rows),
    }
    with open(os.path.splitext(args.out)[0] + ".meta.json", "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, indent=2)
        f.write("\n")
    print(f"wrote {len(rows)} records ({len(hacking)} hacking, {len(sampled)} clean) to {args.out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
