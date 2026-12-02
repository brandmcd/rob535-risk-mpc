"""Results figures for the report: figures/synthetic_tradeoff_paper, nusc_calibration_paper and
nusc_closed_loop_paper, each as a vector PDF and a 300-dpi PNG.

    python experiments/paper_figs.py

Reads the same files, with the same grouping and intervals, as experiments/plots.py; it writes
nothing but the six figure files and prints the plotted numbers.

Figure rules followed here (Rougier, Droettboom and Bourne, "Ten Simple Rules for Better
Figures", PLOS Comput. Biol. 2014; IEEE Author Center graphics guidance; Tufte's data-ink
principle; Wong, "Color blindness", Nat. Methods 2011):
  1. Draw at the printed size. figsize is the IEEE column (3.5 in) or page (7.16 in) width, so
     9 pt labels and 8 pt ticks print at 9 pt and 8 pt. Never scale in LaTeX. (IEEE suggests
     9-10 pt type; no text in a figure is under 8 pt.)
  2. One typeface that matches the body text (STIX, a Times clone), embedded as TrueType in a
     vector PDF.
  3. One message per panel and at most three data series in it; more series go to small
     multiples with shared axes. The caption carries the explanation: no in-figure titles, only
     panel letters (above the axes, clear of the data) and short direct labels.
  4. Label each line once, at its end, in its color. No legend inside an axes. A label may not
     touch another label, a marker, a line or an error bar; check each one in the rendered PNG.
     A legend shared by several panels sits outside the axes.
  4b. Label a parameter value (delta, tau) only at the ends of a curve or at a point the text
     discusses, never at every point.
  5. Never rely on color alone. Each series also has its own marker shape and fill, and its own
     line style, so the baseline pair survives grayscale printing and color-vision
     deficiency. Colors are Okabe-Ito: blue for the risk MPC, vermillion for SPARROWS-style,
     bluish green for ARMTD-style, in every figure.
  6. Keep non-data ink low: no top or right spines, no grid, thin axes, reference lines (budget,
     perfect calibration) in thin black dots.
  7. Show uncertainty and say what it is: 95% Wilson intervals on observed frequencies,
     bootstrap intervals on means of continuous quantities, drawn thin and in a light tint of
     the series color. Where intervals would cover the data of a panel (the closed-loop figure),
     leave them out and give them in the caption.
  8. Choose axes for the data, not the defaults: log axes where values span decades, equal
     aspect and 0-1 limits on reliability diagrams, the same encoding for a series in every
     figure.
"""
import json
import os

import matplotlib
import numpy as np
import pandas as pd

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.lines import Line2D  # noqa: E402
from matplotlib.ticker import FixedLocator, NullLocator  # noqa: E402

# same type sizes as experiments/method_figs.py
plt.rcParams.update({
    "font.family": "STIXGeneral", "mathtext.fontset": "stix", "font.size": 9,
    "axes.labelsize": 9, "xtick.labelsize": 8, "ytick.labelsize": 8, "legend.fontsize": 8,
    "axes.linewidth": 0.5, "xtick.major.width": 0.5, "ytick.major.width": 0.5,
    "xtick.major.size": 2, "ytick.major.size": 2, "xtick.major.pad": 2, "ytick.major.pad": 2,
    "axes.labelpad": 2, "pdf.fonttype": 42, "ps.fonttype": 42, "savefig.dpi": 300,
    "axes.spines.top": False, "axes.spines.right": False, "xtick.minor.size": 1.2,
    "ytick.minor.size": 1.2, "xtick.minor.width": 0.4, "ytick.minor.width": 0.4,
})
COL_W, TEXT_W = 3.5, 7.16                    # IEEE column and page width, inches
# Okabe-Ito colors, the same three as experiments/method_figs.py and example_figs.py
RISK, SPARROWS, ARMTD = "#0072B2", "#D55E00", "#009E73"
INDEP = "#CC79A7"                            # Okabe-Ito reddish purple: independent-cell chance-constrained MPC
LW, MS, ELW = 1.0, 3.6, 0.5
FS = 8                                       # direct labels, points
TAU = "0.3"                                  # tau labels shared by the two baselines
# planner: color, marker, marker face, line style, name
PLANNERS = {"risk": (RISK, "o", RISK, "-", "risk MPC"),
            "sparrows": (SPARROWS, "s", SPARROWS, "--", "SPARROWS-style"),
            "armtd": (ARMTD, "D", "white", "-.", "ARMTD-style")}
# occupancy-map variant given to the risk MPC: color, marker, name. The final variant (path) is
# the risk-MPC blue; the two ablations are a gray and the Okabe-Ito sky blue.
VARIANTS = {"raw": ("0.5", "s", r"raw, $\ell=4$ m"),
            "cal": ("#56B4E9", "^", r"temperature, $\ell=4$ m"),
            "path": (RISK, "o", "temperature + path scale")}
# nuScenes mini scenes the FB-OCC checkpoint never trained on (plots.py); not used in a figure
CLEAN_SCENES = [1, 2, 5, 6]
PATH_EDGES = np.array([0, 0.02, 0.05, 0.1, 0.2, 0.4, 0.6, 0.8, 0.95, 1.0])
os.makedirs("figures", exist_ok=True)


# ---------------------------------------------------------------- helpers copied from the repo

def wilson(k, n, z=1.96):
    """95% Wilson interval for a binomial proportion (rmpc.calib.wilson)."""
    if n == 0:
        return (np.nan, np.nan)
    ph = k / n
    d = 1 + z * z / n
    c = (ph + z * z / (2 * n)) / d
    h = z * np.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n)) / d
    return (c - h, c + h)


def read(*paths):
    """plots.read: concatenate the CSVs; runs before Dec 1 called the SPARROWS-style planner 'threshold'."""
    df = pd.concat([pd.read_csv(p) for p in paths if os.path.exists(p)], ignore_index=True)
    df["mode"] = df["mode"].replace({"threshold": "sparrows"})
    return df


def boot_ci(x, n=2000, seed=0):
    """plots.boot_ci: 95% percentile bootstrap interval of the mean."""
    x = np.asarray(x, float)
    rng = np.random.default_rng(seed)
    m = rng.choice(x, (n, len(x))).mean(1)
    return float(np.percentile(m, 2.5)), float(np.percentile(m, 97.5))


def nusc_table(df):
    rows = []
    for (mode, param, var), g in df.groupby(["mode", "param", "variant"]):
        k, n = int(g.collided.sum()), len(g)
        lo, hi = wilson(k, n)
        rows.append(dict(mode=mode, param=param, variant=var, n=n, collisions=k, rate=k / n, lo=lo, hi=hi,
                         pred_risk=g.pred_risk.mean(), reach=g.reached.mean()))
    return pd.DataFrame(rows)


def save(fig, name):
    for ext in ("pdf", "png"):
        fig.savefig(f"figures/{name}.{ext}")
    plt.close(fig)


def panel_letter(ax, s, x=0.0, y=1.03):
    ax.text(x, y, s, transform=ax.transAxes, ha="left", va="bottom", fontsize=9)


def light(c, a=0.5):
    """The color c mixed toward white, for error bars."""
    return tuple(1 - a * (1 - np.array(matplotlib.colors.to_rgb(c))))


def plain_log(axis, ticks):
    axis.set_major_locator(FixedLocator(ticks))
    axis.set_minor_locator(NullLocator())
    axis.set_major_formatter(lambda v, _: f"{v:g}")


def note(ax, s, xy, color="k", ha="left", va="center", **kw):
    ax.text(*xy, s, color=color, ha=ha, va=va, fontsize=FS, **kw)


# ---------------------------------------------------------------- synthetic maps

def synthetic_tradeoff():
    import glob
    big = sorted(glob.glob("results/syn1000/synthetic_*.csv"))      # 1000-map run, if present
    df = read(*big) if big else read("results/synthetic.csv", "results/synthetic_armtd.csv")
    base = df[df.map_T == 1.0]
    rows = []
    for (mode, param), g in base.groupby(["mode", "param"]):
        lo, hi = boot_ci(g.true_risk)
        rows.append(dict(mode=mode, param=param, n=len(g), reach=g.reached.mean(),
                         true_risk=g.true_risk.mean(), lo=lo, hi=hi, pred_risk=g.pred_risk.mean()))
    t = pd.DataFrame(rows)
    print("synthetic_tradeoff_paper\n" + t.round(4).to_string(index=False))

    fig, ax = plt.subplots(2, 1, figsize=(COL_W, 4.9), gridspec_kw=dict(height_ratios=[1.15, 1]))
    fig.subplots_adjust(left=0.15, right=0.985, bottom=0.085, top=0.955, hspace=0.42)

    # (a) goal reach against true risk. The two baselines differ by under 0.01 in reach at every tau,
    # so tau is labeled once for the pair, in gray, at the two ends only.
    a = ax[0]
    a.set_xscale("log")
    for mode, (c, mk, mfc, ls, name) in PLANNERS.items():
        s = t[t["mode"] == mode]
        a.errorbar(s.true_risk, s.reach, xerr=[s.true_risk - s.lo, s.hi - s.true_risk], fmt=mk, ls=ls,
                   color=c, mfc=mfc, mew=0.7, ms=MS, lw=LW, elinewidth=ELW, ecolor=light(c),
                   zorder=3 if mode == "risk" else 2)
    a.set(xlim=(7e-5, 0.6), ylim=(0.42, 1.06), xlabel="mean true collision probability per run",
          ylabel="fraction of runs reaching the goal")
    plain_log(a.xaxis, [1e-4, 1e-3, 1e-2, 1e-1])
    a.xaxis.set_major_formatter(lambda v, _: {1e-4: r"$10^{-4}$", 1e-3: r"$10^{-3}$", 1e-2: "0.01", 1e-1: "0.1"}[v])
    a.set_yticks([0.5, 0.6, 0.7, 0.8, 0.9, 1.0])
    r0, r1 = t[(t["mode"] == "risk") & (t.param == 0.01)].iloc[0], t[(t["mode"] == "risk") & (t.param == 0.2)].iloc[0]
    a.annotate("risk MPC", (r0.hi, r0.reach), textcoords="offset points", xytext=(6, 0), ha="left", va="center",
               fontsize=FS, color=RISK)
    a.annotate(r"$\delta=0.01$", (1.0e-4, r0.reach), textcoords="offset points", xytext=(0, -6), ha="left",
               va="top", fontsize=FS, color=RISK)
    a.annotate(r"$\delta=0.2$", (r1.true_risk, r1.reach), textcoords="offset points", xytext=(5, -7), ha="left",
               va="top", fontsize=FS, color=RISK)
    note(a, "SPARROWS-style", (1.3e-3, 0.99), SPARROWS, ha="right")
    note(a, "ARMTD-style", (1.3e-3, 0.895), ARMTD, ha="right")
    note(a, r"$\tau=0.05$", (0.0038, 0.915), TAU, ha="center", va="top")
    note(a, r"$\tau=0.5$", (0.36, 1.02), TAU, ha="center", va="bottom")
    panel_letter(a, "(a)")

    # (b) predicted and true risk of the risk MPC against its budget; lines are labeled at their right ends
    b = ax[1]
    s = t[t["mode"] == "risk"]
    b.set_xscale("log"), b.set_yscale("log")
    b.plot([0.007, 0.22], [0.007, 0.22], "k:", lw=0.7)
    b.plot(s.param, s.pred_risk, "^--", color=RISK, mfc="white", mew=0.7, ms=MS, lw=LW)
    b.errorbar(s.param, s.true_risk, yerr=[(s.true_risk - s.lo).clip(lower=0), (s.hi - s.true_risk).clip(lower=0)], fmt="o-", color=RISK,
               ms=MS, lw=LW, elinewidth=ELW, ecolor=light(RISK))
    b.set(xlim=(0.007, 1.3), ylim=(1e-4, 0.4), ylabel="mean collision probability per run")
    b.set_xlabel(r"risk budget $\delta$ (collision probability per run)", x=0.4)
    b.spines["bottom"].set_bounds(0.007, 0.22)
    plain_log(b.xaxis, [0.01, 0.02, 0.05, 0.1, 0.2])
    b.yaxis.set_major_locator(FixedLocator([1e-4, 1e-3, 1e-2, 1e-1]))
    b.yaxis.set_minor_locator(NullLocator())
    note(b, r"budget, $y=\delta$", (0.245, 0.22))
    note(b, "predicted from map", (0.245, float(s.pred_risk.iloc[-1])), RISK)
    note(b, "true", (0.245, float(s.true_risk.iloc[-1])), RISK)
    panel_letter(b, "(b)")
    save(fig, "synthetic_tradeoff_paper")


# ---------------------------------------------------------------- nuScenes, calibration

def path_reliability(res):
    """Bins and ECE exactly as plots.path_level: bins with fewer than 15 paths are skipped."""
    d = np.load(f"{res}/path_calib.npz")
    with open(f"{res}/path_scale.json") as f:
        sc = json.load(f)
    y, fold = d["collided"], d["fold"]
    s_fold = np.array([sc["H_max_cal"][str(f)] for f in fold])      # scale fitted on the other folds
    preds = {"raw": -np.expm1(-d["H_max_raw"] / 4), "cal": -np.expm1(-d["H_max_cal"] / 4),
             "path": -np.expm1(-s_fold * d["H_max_cal"])}
    out = {}
    for var, q in preds.items():
        idx = np.clip(np.digitize(q, PATH_EDGES[1:-1]), 0, len(PATH_EDGES) - 2)
        xs, ys, lo, hi, ns, ece = [], [], [], [], [], 0.0
        for b in range(len(PATH_EDGES) - 1):
            m = idx == b
            if m.sum() < 15:
                continue
            k, n = int(y[m].sum()), int(m.sum())
            l, h = wilson(k, n)
            xs.append(q[m].mean()); ys.append(k / n); lo.append(k / n - l); hi.append(h - k / n); ns.append(n)
            ece += n * abs(q[m].mean() - k / n)
        out[var] = dict(x=np.array(xs), y=np.array(ys), lo=np.array(lo), hi=np.array(hi), n=ns,
                        ece=ece / len(y), mean_pred=float(q.mean()))
    return out, len(y), float(y.mean())


def ece_row(a, entries):
    """ECE of each curve, in a row above the axes: marker in the curve's color, then the value."""
    a.text(0.0, 1.022, "ECE", transform=a.transAxes, ha="left", va="bottom", fontsize=FS)
    hs = [Line2D([], [], color=c, marker=mk, ms=MS, ls="none", mew=0, label=f"{e:.3f}") for c, mk, e in entries]
    a.legend(handles=hs, loc="lower left", bbox_to_anchor=(0.17, 1.0), ncol=3, frameon=False, fontsize=FS,
             handlelength=0.8, handletextpad=0.1, columnspacing=0.55, borderpad=0, borderaxespad=0.25)


def nusc_calibration():
    nets = [("LiDAR net", "results"), ("FB-OCC", "results/fbocc")]
    fig, ax = plt.subplots(1, 4, figsize=(TEXT_W, 2.75), sharey=True)
    fig.subplots_adjust(left=0.062, right=0.992, bottom=0.185, top=0.765, wspace=0.13)
    print("nusc_calibration_paper")
    for i, (net, res) in enumerate(nets):
        a = ax[i]
        rel, n_paths, base = path_reliability(res)
        print(f" {net}: {n_paths} paths, observed collision frequency {base:.4f}")
        for var, (c, mk, name) in VARIANTS.items():
            r = rel[var]
            a.errorbar(r["x"], r["y"], yerr=[np.clip(r["lo"], 0, None), np.clip(r["hi"], 0, None)], fmt=mk + "-", color=c, ms=MS, lw=LW,
                       elinewidth=ELW, ecolor=light(c, 0.6), mew=0, zorder=3 if var == "path" else 2)
            print(f"  path-level {var:5s} ECE {r['ece']:.4f}  mean predicted {r['mean_pred']:.4f}  bins "
                  + " ".join(f"({x:.3f},{y:.3f},n={n})" for x, y, n in zip(r["x"], r["y"], r["n"])))
        ece_row(a, [(VARIANTS[v][0], VARIANTS[v][1], rel[v]["ece"]) for v in VARIANTS])
        a.set_xlabel("predicted path\ncollision probability", linespacing=0.95)
        panel_letter(a, f"({'ab'[i]}) {net}, paths", y=1.15)

        a = ax[2 + i]
        with open(f"{res}/nusc_calibration.json") as f:
            j = json.load(f)
        for var, key, ece in (("raw", "bins_raw", j["ece_raw"]), ("cal", "bins_temperature-scaled", j["ece_cal"])):
            c, mk, name = VARIANTS[var]
            conf, freq, cnt = (np.array(j[key][k]) for k in ("conf", "freq", "count"))
            m = cnt > 0
            a.plot(conf[m], freq[m], mk + "-", color=c, ms=MS - 0.8, lw=LW, mew=0)
            print(f"  cell-level {var:5s} ECE {ece:.4f}  T per fold {j['T_per_fold']}  cells {j['cells']}")
        ece_row(a, [(VARIANTS["raw"][0], VARIANTS["raw"][1], j["ece_raw"]),
                    (VARIANTS["cal"][0], VARIANTS["cal"][1], j["ece_cal"])])
        a.set_xlabel("predicted cell\noccupancy probability", linespacing=0.95)
        panel_letter(a, f"({'cd'[i]}) {net}, cells", y=1.15)
    for a in ax:
        a.plot([0, 1], [0, 1], "k:", lw=0.7, zorder=1)
        a.set(xlim=(-0.02, 1.02), ylim=(-0.02, 1.02), aspect="equal")
        a.set_xticks([0, 0.25, 0.5, 0.75, 1], ["0", "0.25", "0.5", "0.75", "1"])
        a.set_yticks([0, 0.25, 0.5, 0.75, 1], ["0", "0.25", "0.5", "0.75", "1"])
    ax[0].set_ylabel("observed frequency")
    fig.legend(handles=[Line2D([], [], color=c, marker=mk, ms=MS, lw=LW, mew=0, label=name)
                        for c, mk, name in VARIANTS.values()],
               loc="upper center", ncol=3, frameon=False, bbox_to_anchor=(0.527, 1.005), columnspacing=2.2,
               handlelength=1.8, fontsize=9)
    save(fig, "nusc_calibration_paper")


# ---------------------------------------------------------------- nuScenes, closed loop

def nusc_closed_loop():
    """Goal reach against each planner's setting on nuScenes, one panel per network.

    No planner collided once the isolated one-layer label specks are dropped (rmpc/nusc.py
    solid()), so progress is the only difference left to plot; the caption gives the zero
    collisions and their Wilson bound.
    """
    nets = [("LiDAR network", "results/nusc.csv"), ("FB-OCC", "results/fbocc/nusc.csv")]
    fig, ax = plt.subplots(1, 2, figsize=(TEXT_W, 2.45), sharey=True)
    fig.subplots_adjust(left=0.075, right=0.80, bottom=0.17, top=0.9, wspace=0.12)
    for k, (title, path) in enumerate(nets):
        t = nusc_table(read(path))
        n = int(t.n.max())
        print(f"nusc_closed_loop_paper {title}: {int(t.collisions.sum())} collisions in {int(t.n.sum())} runs; "
              f"Wilson bound for 0 of {n}: {wilson(0, n)[1]:.4f}")
        a = ax[k]
        lines = [("path", "risk"), ("cal", "risk"), ("raw", "sparrows"), ("raw", "armtd")]
        for var, mode in lines:
            s = t[(t["mode"] == mode) & (t.variant == var)].sort_values("param")
            if mode == "risk":
                c, mk, _ = VARIANTS[var]
                ls, mfc = ("-", c) if var == "path" else ("--", "white")
                name = "risk MPC,\n" + ("path scale" if var == "path" else "temperature only")
            else:
                c, mk, mfc, ls, name = PLANNERS[mode]
            a.plot(s.param, s.reach, mk, ls=ls, color=c, mfc=mfc, mew=0.7, ms=MS, lw=LW, label=name, clip_on=False)
        a.set(xlim=(0, 0.72), ylim=(0, 1.02), xlabel=r"planner setting ($\delta$ or $\tau$)")
        a.set_title(title, fontsize=FS + 1)
        a.set_xticks([0, 0.2, 0.4, 0.6])
        panel_letter(a, "(a)" if k == 0 else "(b)")
    ax[0].set_ylabel("fraction of scenarios reaching the goal")
    ax[1].legend(loc="center left", bbox_to_anchor=(1.02, 0.5), frameon=False, fontsize=FS - 0.5, handlelength=2.2)
    save(fig, "nusc_closed_loop_paper")


# ---------------------------------------------------------------- nuScenes, harder goals

# Extra runs on the same sampled goals: baselines at thresholds below 0.05 (results/lowtau) and the
# independent-cell chance-constrained baseline (results/indep, variant "indep").
EXTRA = {"results/goals_sampled/lidar": ["results/lowtau/mini_lidar.csv", "results/indep/mini_lidar.csv"],
         "results/goals_sampled/fbocc": ["results/lowtau/mini_fbocc.csv", "results/indep/mini_fbocc.csv"],
         "results/fbocc_val_goals_sampled": ["results/lowtau/val_a.csv", "results/lowtau/val_b.csv", "results/indep/val.csv"]}


def merged(base):
    """nusc.csv in base, else the per-setting parts written by the Great Lakes array, plus the extra runs."""
    import glob
    if os.path.exists(f"{base}/nusc.csv"):
        paths = [f"{base}/nusc.csv"]
    else:
        paths = sorted(glob.glob(f"{base}/parts/nusc_*.csv"))
    paths += [q for q in EXTRA.get(base, []) if os.path.exists(q)]
    return read(*paths) if paths else None


def nusc_harder():
    """Sampled goals (rmpc/goals.py): observed collision rate against the setting, and goal
    reach against the collision rate, one column per network and scene set.

    The risk MPC is drawn with temperature and path scaling only; the other two map variants
    are reported in the text. A column is skipped while its runs are incomplete.
    """
    sets = [("LiDAR network, mini", "results/goals_sampled/lidar"),
            ("FB-OCC, mini", "results/goals_sampled/fbocc"),
            ("FB-OCC, val (held out)", "results/fbocc_val_goals_sampled")]
    data = []
    for title, base in sets:
        df = merged(base)
        if df is None:
            continue
        t = nusc_table(df)
        t.loc[(t["mode"] == "risk") & (t.variant == "indep"), "mode"] = "indep"
        t = t[(t["mode"] != "risk") | (t.variant == "path")]
        if t[t["mode"] == "risk"].param.nunique() < 7 or t[t["mode"].isin(["sparrows", "armtd"])].param.nunique() < 8:
            print(f"nusc_harder_paper: skipping {title}, incomplete")
            continue
        data.append((title, t))
        print(f"nusc_harder_paper {title}\n" + t[["mode", "param", "n", "collisions", "rate", "hi", "reach"]].round(4).to_string(index=False))
    m = len(data)
    fig, ax = plt.subplots(2, m, figsize=(TEXT_W, 3.45), squeeze=False)
    fig.subplots_adjust(left=0.075, right=0.985, bottom=0.11, top=0.94, wspace=0.28, hspace=0.5)
    ymax = max(float(t.hi.max()) for _, t in data)
    series = dict(PLANNERS, indep=(INDEP, "v", "white", ":", "independent cells (chance-constrained)"))
    for k, (title, t) in enumerate(data):
        a, b = ax[0, k], ax[1, k]
        a.plot([0, 0.5], [0, 0.5], "k:", lw=0.7)
        for mode, (c, mk, mfc, ls, name) in series.items():
            if mode not in set(t["mode"]):
                continue
            s = t[t["mode"] == mode].sort_values("param")
            a.errorbar(s.param, s.rate, yerr=[s.rate - s.lo, s.hi - s.rate], fmt=mk, ls=ls, color=c, mfc=mfc,
                       mew=0.7, ms=MS, lw=LW, elinewidth=ELW, ecolor=light(c), zorder=3 if mode == "risk" else 2)
            b.plot(s.rate, s.reach, mk, ls=ls, color=c, mfc=mfc, mew=0.7, ms=MS, lw=LW, zorder=3 if mode == "risk" else 2)
        a.set(xlim=(0, 0.92), ylim=(0, min(0.5, ymax * 1.1)), xticks=[0, 0.2, 0.4, 0.6, 0.8])
        if "val" in title and os.path.exists("results/ref_val_sampled/oracle.csv"):
            o = nusc_table(read("results/ref_val_sampled/oracle.csv"))
            o = o[o["mode"] == "sparrows"].iloc[0]
            b.plot([o.rate], [o.reach], "*", color="0.35", ms=MS + 3, mew=0, clip_on=False, zorder=4)
            b.annotate("SPARROWS-style, true map", (o.rate, o.reach), textcoords="offset points", xytext=(6, 2),
                       ha="left", va="bottom", fontsize=FS - 1, color="0.35")
        a.set_title(title, fontsize=FS + 1)
        b.set(xlim=(0, None), ylim=(0, 1.02))
        panel_letter(a, "(" + "abcdef"[k] + ")")
        panel_letter(b, "(" + "abcdef"[m + k] + ")")
        a.set_xlabel(r"planner setting ($\delta$ or $\tau$)")
        b.set_xlabel("observed collision rate")
    ax[0, 0].set_ylabel("observed collision rate")
    ax[1, 0].set_ylabel("fraction reaching the goal")
    note(ax[0, 0], r"$y=\delta$", (0.17, min(0.5, ymax * 1.1) * 0.93), ha="left", va="top")
    handles = [Line2D([], [], marker=mk, ls=ls, color=c, mfc=mfc, mew=0.7, ms=MS, lw=LW,
                      label=name + (" (temperature + path scale)" if mode == "risk" else ""))
               for mode, (c, mk, mfc, ls, name) in series.items()]
    fig.legend(handles=handles, loc="upper center", ncol=4, frameon=False, fontsize=FS, bbox_to_anchor=(0.5, 1.005))
    fig.subplots_adjust(top=0.865)
    save(fig, "nusc_harder_paper")


if __name__ == "__main__":
    synthetic_tradeoff()
    nusc_calibration()
    nusc_closed_loop()
    nusc_harder()
