"""Summarize constraint_activity.py and run_nusc.py --log-solves output.

Per delta: runs whose first solve met the constraint, the share of those where the first
plan used at least 98% of the budget (active), the share of all feasible solves that were
active, the median budget use of the driven path among runs that reached the goal (spent
hazard / -log(1 - delta)), and mean predicted and true risk. delta = 0.999 is the
constraint-off control.

    python experiments/activity_summary.py
"""
import os
import sys

import numpy as np
import pandas as pd

GAP = 0.02


def table(d, extra=()):
    rows = []
    for keys, g in d.groupby(list(extra) + ["param"]):
        H = -np.log1p(-g.pred_risk.clip(upper=1 - 1e-9))
        use = H / -np.log1p(-g.param.clip(upper=1 - 1e-9))
        first = g[g.first_ok == 1]
        row = dict(zip(list(extra) + ["param"], keys if isinstance(keys, tuple) else (keys,)))
        row.update(n=len(g), reach=g.reached.mean(),
                   first_feasible=len(first) / len(g),
                   first_active=(first.first_use.astype(float) >= 1 - GAP).mean() if len(first) else np.nan,
                   solves_active=g.active.sum() / max(g.ok.sum(), 1),
                   runs_any_active=(g.active > 0).mean(),
                   use_reached=use[g.reached == 1].median(),
                   over_budget=(use > 1 + GAP).mean(),
                   pred=g.pred_risk.mean())
        for c in ("true_risk", "collided"):
            if c in g:
                row[c] = g[c].mean()
        rows.append(row)
    return pd.DataFrame(rows)


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "results/activity"
    pd.set_option("display.width", 200)
    out = []
    syn = os.path.join(root, "synthetic.csv")
    if os.path.exists(syn):
        d = pd.read_csv(syn)
        t = table(d, ["kappa"])
        # how often the cost alone (delta = 0.999) would already have stayed under each delta, per map
        off = d[d.param == 0.999].set_index(["kappa", "seed"]).pred_risk
        t["cost_alone_under"] = [
            (off.loc[r.kappa] <= r.param).mean() if r.param < 0.999 and r.kappa in off.index.levels[0]
            else np.nan for r in t.itertuples()]
        out.append("Synthetic roads\n" + t.round(3).to_string(index=False))
    nus = os.path.join(root, "nusc_mini_lidar.csv")
    if os.path.exists(nus):
        out.append("nuScenes mini, LiDAR, sampled goals, path scale\n"
                   + table(pd.read_csv(nus)).round(3).to_string(index=False))
    text = "\n\n".join(out)
    print(text)
    with open(os.path.join(root, "SUMMARY.txt"), "w") as f:
        f.write(text + "\n")


if __name__ == "__main__":
    main()
