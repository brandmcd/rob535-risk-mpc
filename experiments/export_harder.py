"""Harder-goal tables for the project page: site/data/harder.json.

    python experiments/export_harder.py

One table per network and scene set (sampled and lane-change goals), with the same grouping and
Wilson intervals as experiments/paper_figs.py. A set whose runs are incomplete is left out.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from paper_figs import merged, nusc_table  # noqa: E402

SETS = {"lidar": ("LiDAR U-Net, mini", "results/goals_{g}/lidar"),
        "fbocc": ("FB-OCC, mini", "results/goals_{g}/fbocc"),
        "fbocc_val": ("FB-OCC, 110 held-out validation scenes", "results/fbocc_val_goals_{g}")}

out = {}
for key, (title, pat) in SETS.items():
    for g in ("sampled", "offset"):
        df = merged(pat.format(g=g))
        if df is None:
            continue
        t = nusc_table(df)
        if t[t["mode"] == "risk"].param.nunique() < 7 or t[t["mode"] != "risk"].param.nunique() < 8:
            print("incomplete:", key, g)
            continue
        out.setdefault(key, {"title": title})[g] = t.round(4).to_dict("records")
with open("site/data/harder.json", "w") as f:
    json.dump(out, f, separators=(",", ":"))
print({k: list(v) for k, v in out.items()})
