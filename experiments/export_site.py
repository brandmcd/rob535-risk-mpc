"""Export closed-loop runs with per-step plans for the project page's simulation viewers.

Writes site/data/stage1_seed<N>.json, site/data/stage2_<net>_<idx>.json and
site/data/summary.json. Grids are base64 uint8 (probability * 255, or 0/1 masks),
x-major: value[i * ny + j] is the cell at xs[i], ys[j].

    python experiments/export_site.py --workers 3
"""
import argparse
import base64
import json
import os
import sys
from multiprocessing import Pool

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rmpc.calib import sigmoid  # noqa: E402
from rmpc.maps import Car, footprint_cells  # noqa: E402
from rmpc.nusc import ZOE, grid_of  # noqa: E402
from rmpc.sim import run_episode  # noqa: E402
from rmpc.synthetic import GOAL, START, make_world  # noqa: E402

OUT = "site/data"
STAGE1_SEEDS = [3, 10]
STAGE1_RUNS = [("risk", 0.02), ("risk", 0.05), ("risk", 0.2), ("sparrows", 0.1), ("sparrows", 0.3),
               ("sparrows", 0.5), ("armtd", 0.1), ("armtd", 0.3), ("armtd", 0.5)]
STAGE2 = [("lidar", "data/stage2/pred.npz", "results/path_scale.json"),
          ("fbocc", "data/stage2/pred_fbocc_max.npz", "results/fbocc/path_scale.json")]
STAGE2_IDX = [125, 54]
STAGE2_RUNS = [("risk", 0.05), ("risk", 0.2), ("sparrows", 0.1), ("sparrows", 0.3), ("armtd", 0.1), ("armtd", 0.3)]


def b64(a, scale=255):
    return base64.b64encode(np.clip(np.round(np.asarray(a, float) * scale), 0, 255).astype(np.uint8).tobytes()).decode()


def clean_nan(v):
    if isinstance(v, float) and v != v:
        return None
    if isinstance(v, dict):
        return {k: clean_nan(x) for k, x in v.items()}
    if isinstance(v, list):
        return [clean_nan(x) for x in v]
    return v


def grid_meta(grid):
    return dict(x0=float(grid.x0), y0=float(grid.y0), res=float(grid.res), nx=int(grid.p.shape[0]), ny=int(grid.p.shape[1]))


def pack_run(mode, param, r, car, **kw):
    plans = [None if p is None else np.round(p, 3).tolist() for p in r["plans"]]
    return dict(planner=mode, param=param, poses=np.round(r["poses"], 3).tolist(), plans=plans,
                spent=np.round(r["spent_log"], 5).tolist(), budget=float(r["budget"]), reached=bool(r["reached"]),
                time=round(float(r["time"]), 2), pred_risk=round(float(r["pred_risk"]), 4), **kw)


def stage1_run(job):
    seed, mode, param = job
    car = Car()
    w = make_world(np.random.default_rng(seed))
    r = run_episode(w.grid, START, GOAL, mode, param, car=car, record=True)
    swept = footprint_cells(w.grid, r["poses"], car)
    touched = [k for k, m in enumerate(w.masks) if (m & swept).any()]
    return seed, pack_run(mode, param, r, car, true_risk=round(w.true_risk(swept), 4), touched=touched)


def stage1_world(seed):
    w = make_world(np.random.default_rng(seed))
    xs, ys = w.grid.xs, w.grid.ys
    obs = []
    for m, q in zip(w.masks[:-2], w.q[:-2]):           # last two masks are the walls
        ii, jj = np.nonzero(m)
        obs.append(dict(cx=round(float(xs[ii].mean()), 3), cy=round(float(ys[jj].mean()), 3),
                        r=round(float(np.sqrt(m.sum() * w.grid.res ** 2 / np.pi)), 3), q=round(float(q), 3)))
    car = Car()
    return dict(kind="synthetic", seed=seed, dt=0.2, grid=dict(**grid_meta(w.grid), p=b64(w.grid.p)),
                obstacles=obs, road_half_width=7.0, start=START.tolist(), goal=GOAL.tolist(),
                car=dict(length=car.length, width=car.width, wheelbase=car.wheelbase, rear_to_center=car.rear_to_center),
                runs=[])


D = {}


def load2():
    if not D:
        d = np.load("data/stage2/samples.npz")
        D.update(occ=d["occ"], seen=d["seen"], speed=d["speed"], goal=d["goal"], scene=d["scene"], token=d["token"])
        for net, pred, scale in STAGE2:
            p = np.load(pred)
            with open(scale) as f:
                sc = {int(k): v for k, v in json.load(f)["H_max_cal"].items() if k != "all"}
            D[net] = dict(logits=p["logits"], fold=p["fold"], T=p["T"], scale=sc)
    return D


def stage2_probs(net, i):
    d = load2()[net]
    fold = int(d["fold"][i])
    z = d["logits"][i].astype(np.float32)
    return sigmoid(z), sigmoid(z / float(d["T"][fold])), 1.0 / d["scale"][fold]


def stage2_run(job):
    net, i, mode, param = job
    d = load2()
    p_raw, p_cal, corr = stage2_probs(net, i)
    # risk MPC uses the temperature-scaled map with the fitted path scale; baselines use the raw map
    p, corr_len = (p_cal, corr) if mode == "risk" else (p_raw, 4.0)
    grid = grid_of(p)
    r = run_episode(grid, np.array([0.0, 0.0, 0.0, d["speed"][i]]), d["goal"][i], mode, param, car=ZOE,
                    t_max=12.0, corr_len=corr_len, record=True)
    swept = footprint_cells(grid, r["poses"], ZOE)
    hits = np.argwhere(swept & d["occ"][i])
    return net, i, pack_run(mode, param, r, ZOE, collided=bool(len(hits)), hit_cells=hits.tolist(),
                            corr_len=round(float(corr_len), 2))


def stage2_scene(net, i):
    d = load2()
    p_raw, p_cal, corr = stage2_probs(net, i)
    grid = grid_of(p_raw)
    names = [s["name"] for s in json.load(open("data/nuscenes/v1.0-mini/scene.json"))]
    return dict(kind="nuscenes", net=net, idx=i, scene=names[int(d["scene"][i])], token=str(d["token"][i]), dt=0.2,
                grid=dict(**grid_meta(grid), p_raw=b64(p_raw), p_cal=b64(p_cal), occ=b64(d["occ"][i], 1),
                          seen=b64(d["seen"][i], 1)),
                start=[0.0, 0.0, 0.0, float(d["speed"][i])], goal=d["goal"][i].tolist(), corr_len_fit=round(float(corr), 2),
                car=dict(length=ZOE.length, width=ZOE.width, wheelbase=ZOE.wheelbase, rear_to_center=ZOE.rear_to_center),
                runs=[])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    worlds = {s: stage1_world(s) for s in STAGE1_SEEDS}
    scenes = {(n, i): stage2_scene(n, i) for n, _, _ in STAGE2 for i in STAGE2_IDX}
    jobs1 = [(s, m, p) for s in STAGE1_SEEDS for m, p in STAGE1_RUNS]
    jobs2 = [(n, i, m, p) for n, _, _ in STAGE2 for i in STAGE2_IDX for m, p in STAGE2_RUNS]
    with Pool(a.workers) as pool:
        r1 = pool.map_async(stage1_run, jobs1, chunksize=1)
        r2 = pool.map_async(stage2_run, jobs2, chunksize=1)
        for seed, run in r1.get():
            worlds[seed]["runs"].append(run)
        for n, i, run in r2.get():
            scenes[(n, i)]["runs"].append(run)
    for s, w in worlds.items():
        with open(f"{OUT}/stage1_seed{s}.json", "w") as f:
            json.dump(w, f, separators=(",", ":"))
    for (n, i), sc in scenes.items():
        with open(f"{OUT}/stage2_{n}_{i}.json", "w") as f:
            json.dump(sc, f, separators=(",", ":"))
    with open("results/summary.json") as f:
        summary = json.load(f)                    # Python's json reads NaN; browsers do not
    with open(f"{OUT}/summary.json", "w") as f:
        json.dump(clean_nan(summary), f, separators=(",", ":"))
    print("wrote", sorted(os.listdir(OUT)))


if __name__ == "__main__":
    main()
