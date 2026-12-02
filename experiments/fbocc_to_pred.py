"""Turn FB-OCC voxel dumps (greatlakes/run_fbocc.sbatch) into data/stage2/pred.npz.

Each dump holds per-voxel obstacle probabilities on the Occ3D grid (200 x 200 x 16,
0.4 m, ego frame), the same grid as our labels, so no resampling is needed. A cell's
obstacle probability combines the voxels in the label band (layers 3-7, 0.2 to 2.2 m)
as 1 - prod(1 - p), or their max with --agg max. Folds and per-fold temperatures follow
train_occnet.py: fold f holds out FOLDS[f] and fits T on FOLDS[f + 1]. With --kfold k,
fold f is every scene whose index mod k is f (used for the 150 val scenes).

The FB-OCC checkpoint was trained on the nuScenes train split, which contains six of the
ten mini scenes. Only scene-0103, 0553, 0796 and 0916 are unseen by the network.
"""
import argparse
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rmpc.calib import fit_temperature, logit  # noqa: E402
from rmpc.nusc import BAND  # noqa: E402

FOLDS = [(0, 1), (2, 3), (4, 5), (6, 7), (8, 9)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dump", help="folder of <sample_token>.npz files")
    ap.add_argument("--data", default="data/stage2/samples.npz")
    ap.add_argument("--out", default="data/stage2/pred_fbocc.npz")
    ap.add_argument("--agg", choices=["union", "max"], default="union")
    ap.add_argument("--kfold", type=int, default=0)
    a = ap.parse_args()
    d = np.load(a.data)
    tokens, scene, Y, M = d["token"], d["scene"], d["occ"], d["seen"]
    P = np.zeros(Y.shape, np.float32)
    missing = []
    for i, tok in enumerate(tokens):
        f = os.path.join(a.dump, f"{tok}.npz")
        if not os.path.exists(f):
            missing.append(tok)
            continue
        v = np.load(f)["obstacle"].astype(np.float32)[:, :, BAND].clip(0, 1)
        P[i] = 1 - np.prod(1 - v, axis=-1) if a.agg == "union" else v.max(-1)
    if missing:
        sys.exit(f"{len(missing)} of {len(tokens)} samples have no dump, e.g. {missing[0]}")
    logits = logit(np.clip(P, 1e-4, 1 - 1e-4)).astype(np.float16)
    folds = FOLDS
    if a.kfold:
        us = np.unique(scene)
        folds = [tuple(us[us % a.kfold == f]) for f in range(a.kfold)]
    fold_of, temps = np.full(len(Y), -1), []
    for f, test in enumerate(folds):
        ca = np.isin(scene, folds[(f + 1) % len(folds)])
        T = fit_temperature(P[ca][M[ca]], Y[ca][M[ca]])
        temps.append(T)
        fold_of[np.isin(scene, test)] = f
        print(f"fold {f}: T = {T:.3f}")
    np.savez_compressed(a.out, logits=logits, fold=fold_of, T=np.array(temps))
    print("wrote", a.out)


if __name__ == "__main__":
    main()
