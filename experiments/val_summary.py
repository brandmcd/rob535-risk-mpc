"""Summarize a stage 2 run: collisions with 95% Wilson bounds, mean predicted risk and goal
reach per planner and setting, plus the colliding runs.

    python experiments/val_summary.py results/fbocc_val/nusc.csv
"""
import json
import os
import sys

import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rmpc.calib import wilson  # noqa: E402


def main():
    path = sys.argv[1]
    df = pd.read_csv(path)
    rows = []
    for (mode, variant, param), g in df.groupby(["mode", "variant", "param"]):
        k, n = int(g.collided.sum()), len(g)
        lo, hi = wilson(k, n)
        rows.append(dict(mode=mode, variant=variant, param=param, n=n, collisions=k,
                         rate=round(k / n, 4), wilson_lo=round(lo, 4), wilson_hi=round(hi, 4),
                         pred_risk=round(g.pred_risk.mean(), 4), reach=round(g.reached.mean(), 3),
                         fails=int((g.fails > 0).sum()), over=int((g.over > 0).sum())))
    tab = pd.DataFrame(rows)
    print(f"{df.idx.nunique()} scenarios in {df.scene.nunique()} scenes, {len(df)} runs, "
          f"{int(df.collided.sum())} collisions")
    print(tab.to_string(index=False))
    hits = df[df.collided == 1].sort_values(["mode", "variant", "param", "idx"])
    print("\ncolliding runs")
    print(hits[["idx", "scene", "mode", "variant", "param", "reached", "pred_risk", "hit_cells"]].to_string(index=False))
    out = os.path.join(os.path.dirname(path), "summary.json")
    with open(out, "w") as f:
        json.dump(dict(scenarios=int(df.idx.nunique()), scenes=int(df.scene.nunique()), runs=len(df),
                       table=rows, collisions=hits.to_dict("records")), f, indent=1)
    print("wrote", out)


if __name__ == "__main__":
    main()
