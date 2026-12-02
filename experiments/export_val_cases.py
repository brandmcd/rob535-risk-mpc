"""Viewer files for hard held-out cases: FB-OCC on nuScenes val, sampled goals (rmpc/goals.py).

    python experiments/export_val_cases.py

Reads data/stage2_val_cases/val_cases.npz (the chosen keyframes, copied from Great Lakes) and the val
results, reruns the three planners at matched collision rates (risk MPC delta = 0.15 with temperature and
path scale; SPARROWS- and ARMTD-style tau = 0.05 on the raw map) with plans recorded, checks each outcome
against the Great Lakes run, and writes site/data/val_<idx>.json plus site/img/cam_<idx>.jpg.
"""
import glob
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))
from export_site import b64, grid_meta, pack_run  # noqa: E402
from rmpc.calib import sigmoid  # noqa: E402
from rmpc.maps import footprint_cells  # noqa: E402
from rmpc.nusc import ZOE, grid_of  # noqa: E402
from rmpc.sim import run_episode  # noqa: E402

RUNS = [("risk", 0.15), ("sparrows", 0.05), ("armtd", 0.05)]
CASES = json.loads(os.environ.get("CASES", "[]"))      # [[idx, gx, gy], ...]
V = dict(np.load("data/stage2_val_cases/val_cases.npz"))
INFO = json.load(open("data/stage2_val_cases/val_cases.json"))
SCALE = {int(k): v for k, v in json.load(open("results/fbocc_val/path_scale.json"))["H_max_cal"].items() if k != "all"}
POS = {int(i): k for k, i in enumerate(V["idx"])}
DF = pd.concat([pd.read_csv(p) for p in glob.glob("results/fbocc_val_goals_sampled/parts/*.csv")])


def maps(i):
    k = POS[i]
    z = V["logits"][k].astype(np.float32)
    f = int(V["fold"][k])
    return k, sigmoid(z), sigmoid(z / float(V["T"][f])), 1.0 / SCALE[f]


def run(job):
    i, gx, gy, mode, param = job
    k, p_raw, p_cal, corr = maps(i)
    p, corr_len = (p_cal, corr) if mode == "risk" else (p_raw, 4.0)
    grid = grid_of(p)
    r = run_episode(grid, np.array([0.0, 0.0, 0.0, float(V["speed"][k])]), np.array([gx, gy]), mode, param, car=ZOE,
                    t_max=12.0, corr_len=corr_len, record=True)
    hits = np.argwhere(footprint_cells(grid, r["poses"], ZOE) & V["occ"][k])
    ref = DF[(DF.idx == i) & (DF["mode"] == mode) & (DF.param == param) & ((DF.variant == "path") if mode == "risk" else True)
             & (abs(DF.gx - gx) < 0.01) & (abs(DF.gy - gy) < 0.01)].iloc[0]
    out = pack_run(mode, param, r, ZOE, collided=bool(len(hits)), hit_cells=hits.tolist(), corr_len=round(float(corr_len), 2))
    return i, out, (bool(len(hits)), bool(r["reached"])), (bool(ref.collided), bool(ref.reached))


def main():
    jobs = [(i, gx, gy, m, p) for i, gx, gy in CASES for m, p in RUNS]
    with Pool(3) as pool:
        res = pool.map(run, jobs, chunksize=1)
    os.makedirs("site/img", exist_ok=True)
    for i, gx, gy in CASES:
        k, p_raw, p_cal, corr = maps(i)
        grid = grid_of(p_raw)
        sc = dict(kind="nuscenes", net="fbocc", idx=i, scene=INFO[str(i)]["scene"], token=INFO[str(i)]["token"], dt=0.2,
                  grid=dict(**grid_meta(grid), p_raw=b64(p_raw), p_cal=b64(p_cal), occ=b64(V["occ"][k], 1),
                            seen=b64(V["seen"][k], 1)),
                  start=[0.0, 0.0, 0.0, float(V["speed"][k])], goal=[gx, gy], corr_len_fit=round(float(corr), 2),
                  car=dict(length=ZOE.length, width=ZOE.width, wheelbase=ZOE.wheelbase, rear_to_center=ZOE.rear_to_center),
                  camera=f"img/cam_{i}.jpg", runs=[r for j, r, _, _ in res if j == i])
        with open(f"site/data/val_{i}.json", "w") as f:
            json.dump(sc, f, separators=(",", ":"))
        from PIL import Image
        im = Image.open(f"data/stage2_val_cases/val_cams/{i}.jpg")
        im.resize((960, round(960 * im.height / im.width))).save(f"site/img/cam_{i}.jpg", quality=80)
    for i, r, got, ref in res:
        print(i, r["planner"] if "planner" in r else r.get("mode"), r.get("param"), "local", got, "GL", ref, "" if got == ref else "MISMATCH")


if __name__ == "__main__":
    main()
