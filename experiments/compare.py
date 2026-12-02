"""Head-to-head comparisons from the larger runs.

1. Matched risk (synthetic): each planner's fraction reaching the goal at the same true
   collision probability, read off its risk-vs-reach curve. Maps are shared across
   planners, so confidence intervals come from resampling maps (paired bootstrap).
2. Miscalibrated maps (synthetic): true risk of every planner when the map is
   overconfident (T = 0.5) or underconfident (T = 2), raw and temperature-corrected.
3. nuScenes: observed collision rate against each planner's setting, all settings.

    python experiments/compare.py
Reads results/syn1000/*.csv and results/nusc.csv + results/dense/nusc_*.csv;
writes results/compare.json and figures/compare_*.png.
"""
import glob
import json
import os
import sys

import matplotlib
import numpy as np
import pandas as pd

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rmpc.calib import wilson  # noqa: E402

COL = {"risk": "#0072B2", "sparrows": "#D55E00", "armtd": "#009E73"}
NAME = {"risk": "Risk MPC (δ)", "sparrows": "SPARROWS-style (τ)", "armtd": "ARMTD-style (τ)"}
TARGETS = [0.005, 0.01, 0.02, 0.03, 0.05]
out = {}


def curve(g):
    """Mean true risk and reach per setting, sorted by risk."""
    c = g.groupby("param").agg(risk=("true_risk", "mean"), reach=("reached", "mean")).sort_values("risk")
    return c.risk.to_numpy(), c.reach.to_numpy()


def reach_at(g, r):
    x, y = curve(g)
    if r < x.min() or r > x.max():
        return np.nan
    return float(np.interp(r, x, y))


def matched_risk(df):
    base = df[df.map_T == 1.0]
    seeds = base.seed.unique()
    rng = np.random.default_rng(0)
    res = {}
    point = {m: [reach_at(base[base["mode"] == m], r) for r in TARGETS] for m in COL}
    boots = {m: [] for m in COL}
    by_seed = {s: g for s, g in base.groupby("seed")}
    for _ in range(300):
        pick = pd.concat([by_seed[s] for s in rng.choice(seeds, len(seeds))])
        for m in COL:
            boots[m].append([reach_at(pick[pick["mode"] == m], r) for r in TARGETS])
    for m in COL:
        b = np.array(boots[m])
        res[m] = [dict(risk=r, reach=p, lo=float(np.nanpercentile(b[:, k], 2.5)), hi=float(np.nanpercentile(b[:, k], 97.5)))
                  for k, (r, p) in enumerate(zip(TARGETS, point[m]))]
    # paired difference: risk MPC minus each baseline
    diff = {}
    for m in ("sparrows", "armtd"):
        d = np.array(boots["risk"]) - np.array(boots[m])
        diff[m] = [dict(risk=r, diff=point["risk"][k] - point[m][k], lo=float(np.nanpercentile(d[:, k], 2.5)),
                        hi=float(np.nanpercentile(d[:, k], 97.5))) for k, r in enumerate(TARGETS)]
    out["matched_risk"] = dict(maps=int(len(seeds)), reach=res, risk_minus_baseline=diff)

    fig, ax = plt.subplots(figsize=(6.4, 4.4))
    for m in COL:
        g = base[base["mode"] == m]
        x, y = curve(g)
        ax.plot(100 * x, y, "o-", color=COL[m], label=NAME[m], ms=4)
    ax.set(xlabel="true collision probability (%)", ylabel="fraction reaching the goal", xlim=(0, 8),
           title=f"Progress at equal risk, {len(seeds)} synthetic maps")
    ax.legend(frameon=False)
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig("figures/compare_matched_risk.png", dpi=170)


def miscal(df):
    rows = []
    for (m, p, T, c), g in df.groupby(["mode", "param", "map_T", "correction_T"]):
        if m != "risk" and p not in (0.1, 0.3):
            continue
        if m == "risk" and p != 0.05:
            continue
        rows.append(dict(mode=m, param=p, map_T=T, corrected=bool(c != 1.0), n=len(g), true_risk=g.true_risk.mean(),
                         reach=g.reached.mean()))
    t = pd.DataFrame(rows)
    out["miscalibration"] = t.round(4).to_dict("records")
    labels = [("risk", 0.05), ("sparrows", 0.1), ("sparrows", 0.3), ("armtd", 0.1), ("armtd", 0.3)]
    fig, ax = plt.subplots(figsize=(7.2, 4.2))
    xs = np.arange(len(labels))
    cases = [(0.5, False, "overconfident map", "///"), (1.0, False, "calibrated map", ""), (2.0, False, "underconfident map", "..")]
    for k, (T, cor, lab, hatch) in enumerate(cases):
        v = [t[(t["mode"] == m) & (t.param == p) & (t.map_T == T) & (t.corrected == cor)].true_risk.mean() for m, p in labels]
        ax.bar(xs + (k - 1) * 0.26, 100 * np.array(v), 0.26, color=[COL[m] for m, _ in labels], alpha=[0.55, 1.0, 0.8][k],
               hatch=hatch, edgecolor="white", label=lab)
    ax.axhline(5, color="k", ls=":", lw=1)
    ax.text(len(labels) - 0.5, 5.3, "δ = 0.05", ha="right", fontsize=9)
    short = {"risk": "Risk MPC\n\u03b4", "sparrows": "SPARROWS\n\u03c4", "armtd": "ARMTD\n\u03c4"}
    ax.set_xticks(xs, [f"{short[m]} = {p}" for m, p in labels])
    ax.set(ylabel="true collision probability (%)", title="Same setting, miscalibrated maps (no correction)")
    from matplotlib.patches import Patch
    ax.legend(handles=[Patch(fc="#9aa3ac", alpha=a, hatch=h, ec="white", label=l)
                       for (_, _, l, h), a in zip(cases, [0.55, 1.0, 0.8])], frameon=False, fontsize=9)
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig("figures/compare_miscalibration.png", dpi=170)


def nusc_dense():
    for net, files in [("lidar", ["results/nusc.csv", "results/dense/nusc_lidar.csv"]),
                       ("fbocc", ["results/fbocc/nusc.csv", "results/dense/nusc_fbocc.csv"])]:
        df = pd.concat([pd.read_csv(f) for f in files if os.path.exists(f)], ignore_index=True)
        df = df[(df["mode"] != "risk") | (df.variant == "path")]
        rows = []
        for (m, p), g in df.groupby(["mode", "param"]):
            k, n = int(g.collided.sum()), len(g)
            lo, hi = wilson(k, n)
            rows.append(dict(mode=m, param=p, n=n, collisions=k, rate=k / n, lo=lo, hi=hi, reach=g.reached.mean()))
        out[f"nusc_dense_{net}"] = pd.DataFrame(rows).round(4).to_dict("records")


if __name__ == "__main__":
    syn = sorted(glob.glob("results/syn1000/synthetic_*.csv"))
    if syn:
        df = pd.concat([pd.read_csv(f) for f in syn], ignore_index=True)
        matched_risk(df)
        miscal(df)
    nusc_dense()
    with open("results/compare.json", "w") as f:
        json.dump(out, f, indent=1, default=float)
    print(json.dumps({k: (v if k != "matched_risk" else {kk: vv for kk, vv in v.items() if kk != "reach"}) for k, v in out.items()
                      if not k.startswith("nusc")}, indent=1, default=float)[:4000])
