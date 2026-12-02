"""Stage 2: all planners on nuScenes-mini scenarios using the network's predictions.

Goal is where the recorded car was 4 s later. Risk-MPC variants:
  raw:  raw probabilities, corr_len = 4 m
  cal:  temperature-scaled, corr_len = 4 m
  path: temperature-scaled, corr_len = 1 / s from path_calib.py
Writes results/nusc.csv.

    python experiments/run_nusc.py --workers 3
"""
import argparse
import csv
import json
import os
import sys
import time
from multiprocessing import Pool

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rmpc.calib import sigmoid  # noqa: E402
from rmpc.maps import footprint_cells  # noqa: E402
from rmpc.nusc import ZOE, grid_of, usable  # noqa: E402
from rmpc.sim import run_episode  # noqa: E402

DELTAS = [0.02, 0.05, 0.1, 0.2]
TAUS = [0.1, 0.3, 0.5]
FIELDS = ["idx", "scene", "mode", "param", "variant", "T", "corr_len", "reached", "time", "path_len",
          "pred_risk", "collided", "hit_cells", "fails", "over", "solve_time"]
D = {}


def load(data, pred, scale_file="results/path_scale.json"):
    d, p = np.load(data), np.load(pred)
    if os.path.exists(scale_file):
        with open(scale_file) as f:
            D["scale"] = {int(k): v for k, v in json.load(f)["H_max_cal"].items() if k != "all"}
    D.update(occ=d["occ"], seen=d["seen"], speed=d["speed"], goal=d["goal"], scene=d["scene"],
             logits=p["logits"], fold=p["fold"], T=p["T"], usable=usable(d))


def run(job):
    i, mode, param, variant = job
    fold = int(D["fold"][i])
    T = float(D["T"][fold]) if variant in ("cal", "path") else 1.0
    corr_len = 1.0 / D["scale"][fold] if variant == "path" else 4.0
    p = sigmoid(D["logits"][i].astype(np.float32) / T)
    grid = grid_of(p)
    start = np.array([0.0, 0.0, 0.0, D["speed"][i]])
    r = run_episode(grid, start, D["goal"][i], mode, param, car=ZOE, t_max=12.0, corr_len=corr_len)
    swept = footprint_cells(grid, r["poses"], ZOE)
    hits = int((swept & D["occ"][i]).sum())
    seg = np.diff(r["poses"][:, :2], axis=0)
    return dict(idx=i, scene=int(D["scene"][i]), mode=mode, param=param, variant=variant,
                T=round(T, 4), corr_len=round(corr_len, 3), reached=int(r["reached"]), time=round(r["time"], 2),
                path_len=round(float(np.hypot(*seg.T).sum()), 2), pred_risk=round(r["pred_risk"], 5),
                collided=int(hits > 0), hit_cells=hits, fails=r["fails"], over=r["over"],
                solve_time=round(r["solve_time"], 4))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/stage2/samples.npz")
    ap.add_argument("--pred", default="data/stage2/pred.npz")
    ap.add_argument("--out", default="results/nusc.csv")
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--modes", default="risk,sparrows,armtd", help="comma-separated planners to run")
    ap.add_argument("--append", action="store_true", help="add rows to --out instead of overwriting it")
    ap.add_argument("--scale", default="results/path_scale.json", help="path scale from path_calib.py")
    ap.add_argument("--deltas", default=",".join(map(str, DELTAS)))
    ap.add_argument("--taus", default=",".join(map(str, TAUS)))
    a = ap.parse_args()
    load(a.data, a.pred, a.scale)
    idx = np.where(D["usable"])[0]
    if a.limit:
        idx = idx[:a.limit]
    variants = ["raw", "cal"] + (["path"] if "scale" in D else [])
    deltas, taus = [float(x) for x in a.deltas.split(",")], [float(x) for x in a.taus.split(",")]
    jobs = [(int(i), "risk", d, v) for i in idx for d in deltas for v in variants]
    jobs += [(int(i), m, t, "raw") for i in idx for t in taus for m in ("sparrows", "armtd")]
    jobs = [j for j in jobs if j[1] in a.modes.split(",")]
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    t0 = time.time()
    with open(a.out, "a" if a.append else "w", newline="") as f, Pool(a.workers, initializer=load, initargs=(a.data, a.pred, a.scale)) as pool:
        wr = csv.DictWriter(f, FIELDS)
        if not a.append:
            wr.writeheader()
        for k, row in enumerate(pool.imap_unordered(run, jobs, chunksize=2)):
            wr.writerow(row)
            if k % 50 == 0:
                f.flush()
                print(f"{k}/{len(jobs)} {time.time() - t0:.0f}s", flush=True)
    print("done", a.out, f"{time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
