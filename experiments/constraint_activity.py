"""Is the risk constraint active? Synthetic roads, risk MPC only.

For each map and delta, runs the risk MPC with the default route cost (kappa = 100) and with
kappa = 0, where only the constraint keeps the car away from hazard. A run at delta = 0.999
with each kappa shows what the cost alone does on the same map. Each row is one run; the
per-solve columns count solves that met the constraint and those that left less than
ACTIVE_GAP of the remaining budget unused.

    python experiments/constraint_activity.py --maps 200 --workers 3 --out results/activity/synthetic.csv
"""
import argparse
import csv
import os
import sys
import time
from multiprocessing import Pool

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rmpc.maps import Car, footprint_cells  # noqa: E402
from rmpc.sim import run_episode  # noqa: E402
from rmpc.synthetic import GOAL, START, make_world  # noqa: E402

DELTAS = [0.01, 0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.999]
KAPPAS = [100.0, 0.0]
ACTIVE_GAP = 0.02
FIELDS = ["seed", "kappa", "param", "reached", "time", "pred_risk", "true_risk", "fails", "over",
          "solves", "ok", "active", "first_ok", "first_use", "lam_med"]


def summarize(solves):
    """solves: rows of (budget left, planned hazard, multiplier, ok)."""
    left, plan, lam, ok = solves.T
    ok = ok > 0.5
    use = np.where(left > 1e-9, plan / np.maximum(left, 1e-9), np.inf)
    active = ok & (use >= 1 - ACTIVE_GAP)
    return dict(solves=len(left), ok=int(ok.sum()), active=int(active.sum()),
                first_ok=int(ok[0]) if len(ok) else 0,
                first_use=round(float(use[0]), 4) if len(ok) and ok[0] else "",
                lam_med=round(float(np.median(lam[ok])), 4) if ok.any() else "")


def run(job):
    seed, kappa, delta = job
    car = Car()
    w = make_world(np.random.default_rng(seed))
    r = run_episode(w.grid, START, GOAL, "risk", delta, car=car, kappa=kappa, log_solves=True)
    swept = footprint_cells(w.grid, r["poses"], car)
    return dict(seed=seed, kappa=kappa, param=delta, reached=int(r["reached"]),
                time=round(r["time"], 2), pred_risk=round(r["pred_risk"], 6),
                true_risk=round(w.true_risk(swept), 6), fails=r["fails"], over=r["over"],
                **summarize(r["solves"]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--maps", type=int, default=200)
    ap.add_argument("--seed0", type=int, default=0)
    ap.add_argument("--deltas", default=",".join(map(str, DELTAS)))
    ap.add_argument("--kappas", default=",".join(map(str, KAPPAS)))
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--out", default="results/activity/synthetic.csv")
    a = ap.parse_args()
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    floats = lambda v: [float(x) for x in v.split(",") if x]
    todo = [(s, k, d) for s in range(a.seed0, a.seed0 + a.maps)
            for k in floats(a.kappas) for d in floats(a.deltas)]
    t0 = time.time()
    with open(a.out, "w", newline="") as f, Pool(a.workers) as pool:
        wr = csv.DictWriter(f, FIELDS)
        wr.writeheader()
        for i, row in enumerate(pool.imap_unordered(run, todo, chunksize=2)):
            wr.writerow(row)
            if i % 50 == 0:
                f.flush()
                print(f"{i}/{len(todo)} {time.time() - t0:.0f}s", flush=True)
    print("done", a.out, f"{time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
