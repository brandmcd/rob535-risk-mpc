"""Stage 2: all planners on nuScenes-mini scenarios using the network's predictions.

Goal is where the recorded car was 4 s later. Risk-MPC variants:
  raw:  raw probabilities, corr_len = 4 m
  cal:  temperature-scaled, corr_len = 4 m
  path: temperature-scaled, corr_len = 1 / s from path_calib.py
--goals picks the goal set (rmpc/goals.py): recorded (default, as before), offset (lane
change at 4 s and about 8 s) or sampled (10-25 m ahead, near obstacles when possible).
--speed_scale multiplies the recorded start speed. Writes results/nusc.csv.

    python experiments/run_nusc.py --workers 3
"""
import argparse
import csv
import json
import os
import sys
import time
from functools import partial
from multiprocessing import Pool

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rmpc.calib import sigmoid  # noqa: E402
from rmpc.maps import footprint_cells  # noqa: E402
from rmpc.goals import make_goals  # noqa: E402
from rmpc.nusc import RES, ZOE, grid_of, usable  # noqa: E402
from rmpc.sim import run_episode  # noqa: E402
from constraint_activity import summarize  # noqa: E402

DELTAS = [0.02, 0.05, 0.1, 0.2]
TAUS = [0.1, 0.3, 0.5]
FIELDS = ["idx", "scene", "mode", "param", "variant", "T", "corr_len", "reached", "time", "path_len",
          "pred_risk", "collided", "hit_cells", "fails", "over", "solve_time", "goal_kind", "goal_tag",
          "gx", "gy", "goal_clear"]
ACTIVITY_FIELDS = ["solves", "ok", "active", "first_ok", "first_use", "lam_med"]   # with --log-solves
D = {}


def load(data, pred, scale_file="results/path_scale.json", speed_scale=1.0, log_solves=False):
    d, p = np.load(data), np.load(pred)
    D["log_solves"] = log_solves
    if os.path.exists(scale_file):
        with open(scale_file) as f:
            D["scale"] = {int(k): v for k, v in json.load(f)["H_max_cal"].items() if k != "all"}
    D.update(occ=d["occ"], seen=d["seen"], speed=d["speed"] * speed_scale, goal=d["goal"], scene=d["scene"],
             track=d["track"],
             logits=p["logits"], fold=p["fold"], T=p["T"], usable=usable(d))


def goals_of(i, kind):
    return [(g, kind, tag, c) for g, tag, c in
            make_goals(kind, D["occ"][i], D["seen"][i], D["goal"][i], D["track"][i], seed=i)]


def run(job):
    i, mode, param, variant, (goal, kind, tag, gclear) = job
    fold = int(D["fold"][i])
    T = float(D["T"][fold]) if variant in ("cal", "path", "indep") else 1.0
    # indep: chance-constrained baseline that counts every cell along the path as its own obstacle
    # (Blackmore et al. 2011 style), i.e. the hazard model with the correlation length of one grid cell
    corr_len = 1.0 / D["scale"][fold] if variant == "path" else (RES if variant == "indep" else 4.0)
    p = sigmoid(D["logits"][i].astype(np.float32) / T)
    grid = grid_of(p)
    start = np.array([0.0, 0.0, 0.0, D["speed"][i]])
    log = D["log_solves"] and mode == "risk"
    r = run_episode(grid, start, goal, mode, param, car=ZOE, t_max=12.0, corr_len=corr_len, log_solves=log)
    swept = footprint_cells(grid, r["poses"], ZOE)
    hits = int((swept & D["occ"][i]).sum())
    seg = np.diff(r["poses"][:, :2], axis=0)
    extra = summarize(r["solves"]) if log else {}
    return dict(**extra, idx=i, scene=int(D["scene"][i]), mode=mode, param=param, variant=variant,
                T=round(T, 4), corr_len=round(corr_len, 3), reached=int(r["reached"]), time=round(r["time"], 2),
                path_len=round(float(np.hypot(*seg.T).sum()), 2), pred_risk=round(r["pred_risk"], 5),
                collided=int(hits > 0), hit_cells=hits, fails=r["fails"], over=r["over"],
                solve_time=round(r["solve_time"], 4), goal_kind=kind, goal_tag=tag,
                gx=round(float(goal[0]), 2), gy=round(float(goal[1]), 2), goal_clear=round(float(gclear), 2))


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
    ap.add_argument("--goals", choices=["recorded", "offset", "sampled"], default="recorded")
    ap.add_argument("--speed_scale", type=float, default=1.0)
    ap.add_argument("--stride", type=int, default=1, help="keep every n-th usable scenario")
    ap.add_argument("--variants", default="", help="risk-MPC map variants (default raw,cal and path if scaled)")
    ap.add_argument("--log-solves", action="store_true",
                    help="add per-solve constraint activity columns (constraint_activity.summarize)")
    a = ap.parse_args()
    init = (a.data, a.pred, a.scale, a.speed_scale, a.log_solves)
    load(*init)
    idx = np.where(D["usable"])[0]
    idx = idx[::a.stride]
    if a.limit:
        idx = idx[:a.limit]
    variants = a.variants.split(",") if a.variants else ["raw", "cal"] + (["path"] if "scale" in D else [])
    deltas, taus = [float(x) for x in a.deltas.split(",")], [float(x) for x in a.taus.split(",")]
    with Pool(a.workers, initializer=load, initargs=init) as pool:
        G = dict(zip(map(int, idx), pool.map(partial(goals_of, kind=a.goals), map(int, idx))))
    print(sum(map(len, G.values())), "goals over", len(idx), "scenarios", flush=True)
    jobs = [(int(i), "risk", d, v, g) for i in idx for g in G[int(i)] for d in deltas for v in variants]
    jobs += [(int(i), m, t, "raw", g) for i in idx for g in G[int(i)] for t in taus for m in ("sparrows", "armtd")]
    jobs = [j for j in jobs if j[1] in a.modes.split(",")]
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    t0 = time.time()
    with open(a.out, "a" if a.append else "w", newline="") as f, Pool(a.workers, initializer=load, initargs=init) as pool:
        wr = csv.DictWriter(f, FIELDS + (ACTIVITY_FIELDS if a.log_solves else []))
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
