"""Figure: the one-cell obstacle label that every counted nuScenes collision touched.

Left: front camera with the labeled cell projected in (made on Great Lakes from the
nuScenes camera frames, see figures/src). Right: the Occ3D obstacle map before the
speck filter in rmpc/nusc.py solid(), with that cell marked.

    python experiments/phantom_fig.py --idx 128 --cell 119 97
"""
import argparse

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import Rectangle  # noqa: E402

PINK = "#CC79A7"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--samples", default="data/stage2/samples_v1_nospeckfilter.npz")
    ap.add_argument("--idx", type=int, default=128)
    ap.add_argument("--cell", type=int, nargs=2, default=[119, 97])
    ap.add_argument("--cam", default="figures/src/phantom_cam_7.8m.jpg")
    ap.add_argument("--out", default="figures/phantom_label.png")
    a = ap.parse_args()
    occ = np.load(a.samples)["occ"][a.idx]
    res, x0 = 0.4, -40 + 0.2
    i, j = a.cell
    fig, ax = plt.subplots(1, 2, figsize=(10, 3.6), gridspec_kw=dict(width_ratios=[1.75, 1]))
    ax[0].imshow(plt.imread(a.cam))
    ax[0].set_axis_off()
    ax[0].set_title("Front camera: the labeled cell is a painted lane line", fontsize=11)
    xs, ys = x0 + res * np.arange(occ.shape[0]), x0 + res * np.arange(occ.shape[1])
    win = (xs > -4) & (xs < 22), (ys > -9) & (ys < 9)
    ax[1].imshow(occ[np.ix_(*win)].T, origin="lower", cmap="Greys", vmin=0, vmax=1.6,
                 extent=[xs[win[0]][0] - res / 2, xs[win[0]][-1] + res / 2, ys[win[1]][0] - res / 2, ys[win[1]][-1] + res / 2])
    cx, cy = xs[i], ys[j]
    ax[1].add_patch(Rectangle((cx - 0.9, cy - 0.9), 1.8, 1.8, fill=False, ec=PINK, lw=2.5))
    ax[1].add_patch(Rectangle((-1.3, -0.87), 4.08, 1.73, fill=False, ec="black", lw=1.5))
    ax[1].annotate("one 0.4 m cell,\n0.2-0.6 m tall", (cx, cy + 0.9), (cx - 4, cy + 5), fontsize=9, color=PINK,
                   arrowprops=dict(arrowstyle="-", color=PINK))
    ax[1].text(-1.2, -2.2, "car", fontsize=9)
    ax[1].set(xlabel="x (m)", ylabel="y (m)", title="Occ3D obstacle label", aspect="equal")
    ax[1].title.set_fontsize(11)
    for s in ("top", "right"):
        ax[1].spines[s].set_visible(False)
    fig.tight_layout()
    fig.savefig(a.out, dpi=200)
    print("wrote", a.out)


if __name__ == "__main__":
    main()
