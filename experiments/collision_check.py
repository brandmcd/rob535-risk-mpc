"""Replay colliding stage 2 runs and describe what the car hit in the Occ3D labels.

For each colliding row of a run_nusc.py csv, reruns the episode (same goal, planner and
setting), takes the labeled obstacle cells under the swept footprint, and reports their
Occ3D classes, how many height layers they span, and the size of the obstacle blob they
belong to. A one-cell, one-layer blob is the kind of label speck that solid() drops; a hit
on a larger multi-layer blob is a real object in the labels.

    python experiments/collision_check.py results/goals_offset/lidar/nusc.csv \
        --pred data/stage2/pred.npz --scale results/v2/lidar/path_scale.json --occ data/occ3d/gts
"""
import argparse
import glob
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd
from scipy import ndimage

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import run_nusc as rn  # noqa: E402
from rmpc.calib import sigmoid  # noqa: E402
from rmpc.maps import footprint_cells  # noqa: E402
from rmpc.nusc import BAND, OBSTACLE_CLASSES, ZOE, grid_of  # noqa: E402
from rmpc.sim import run_episode  # noqa: E402

NAMES = ["others", "barrier", "bicycle", "bus", "car", "construction_vehicle", "motorcycle",
         "pedestrian", "traffic_cone", "trailer", "truck", "driveable_surface", "other_flat",
         "sidewalk", "terrain", "manmade", "vegetation", "free"]
A = {}


def check(row):
    D = rn.D
    i = int(row["idx"])
    fold = int(D["fold"][i])
    T = float(D["T"][fold]) if row["variant"] in ("cal", "path") else 1.0
    corr = 1.0 / D["scale"][fold] if row["variant"] == "path" else 4.0
    grid = grid_of(sigmoid(D["logits"][i].astype(np.float32) / T))
    start = np.array([0.0, 0.0, 0.0, D["speed"][i]])
    goal = np.array([row["gx"], row["gy"]]) if "gx" in row and not pd.isna(row["gx"]) else D["goal"][i]
    r = run_episode(grid, start, goal, row["mode"], row["param"], car=ZOE, t_max=12.0, corr_len=corr)
    hit = footprint_cells(grid, r["poses"], ZOE) & D["occ"][i]
    tok = A["token"][i]
    f = glob.glob(os.path.join(A["occ"], "*", tok, "labels.npz"))[0]
    lab = np.load(f)
    sem, seen = lab["semantics"][:, :, BAND], lab["mask_lidar"][:, :, BAND] > 0
    obst = np.isin(sem, OBSTACLE_CLASSES) & seen
    comp, _ = ndimage.label(D["occ"][i], structure=np.ones((3, 3)))
    ids = np.unique(comp[hit])
    blob = int(np.isin(comp, ids).sum())
    cls = sem[hit][obst[hit]]
    names = {NAMES[c]: int((cls == c).sum()) for c in np.unique(cls)}
    layers = int(obst[hit].sum(axis=-1).max()) if hit.any() else 0
    ij = np.argwhere(hit)
    xy = (ij.mean(0) * 0.4 - 39.8).round(1).tolist() if len(ij) else []
    return dict(idx=i, scene=os.path.basename(os.path.dirname(os.path.dirname(f))), token=tok,
                mode=row["mode"], variant=row["variant"], param=row["param"], goal_tag=row.get("goal_tag", "rec"),
                replay_collided=bool(hit.any()), hit_cells=int(hit.sum()), max_layers=layers, blob_cells=blob,
                classes=names, hit_xy=xy, reached=bool(r["reached"]))


def init(data, pred, scale, occ):
    rn.load(data, pred, scale)
    A["token"] = np.load(data)["token"]
    A["occ"] = occ


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--data", default="data/stage2/samples.npz")
    ap.add_argument("--pred", default="data/stage2/pred.npz")
    ap.add_argument("--scale", default="results/path_scale.json")
    ap.add_argument("--occ", default="data/occ3d/gts")
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    df = pd.read_csv(a.csv)
    rows = df[df.collided == 1].to_dict("records")
    with Pool(a.workers, initializer=init, initargs=(a.data, a.pred, a.scale, a.occ)) as pool:
        out = pool.map(check, rows)
    path = os.path.join(os.path.dirname(a.csv), "collision_check.json")
    with open(path, "w") as f:
        json.dump(out, f, indent=1)
    o = pd.DataFrame(out)
    print(o.drop(columns=["token"]).to_string(index=False))
    if len(o):
        speck = o.replay_collided & (o.blob_cells <= 1) & (o.max_layers <= 1)
        print(f"\n{len(o)} collisions, {int(o.replay_collided.sum())} reproduced, {int(speck.sum())} on one-cell one-layer blobs")
    print("wrote", path)


if __name__ == "__main__":
    main()
