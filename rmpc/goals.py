"""Harder stage 2 goals, chosen at run time from the labels (prep output is unchanged).

The recorded goal (car center 4 s later) lies on a path the labels already show to be free,
so a planner that follows the road rarely meets an obstacle. Two other goal sets:

  offset:  the recorded goal shifted 3.5 m left or right (a lane change), at 4 s and
           extended along the final heading by the same distance (about 8 s at constant
           speed; prep keeps only 4 s of track).
  sampled: label-free, observed cells 10-25 m ahead within 60 degrees of the heading,
           preferring goals whose straight line passes within 2 m of an obstacle.

Every goal must be reachable on the labels: a cell search from the car's center over cells
farther than half the car width (plus 0.1 m) from any labeled obstacle. A collision on such
a goal is then the planner's doing, not a goal inside a wall.
"""
from collections import deque

import numpy as np
from scipy import ndimage

from .nusc import HALF, RES, X0, ZOE

GOAL_MARGIN = 2.0
LANE = 3.5
NEAR = 2.0


def cell(p):
    return int(np.floor((p[0] - X0 + RES / 2) / RES)), int(np.floor((p[1] - X0 + RES / 2) / RES))


def reachable(occ):
    """Cells reachable from the start center over cells clear of labeled obstacles."""
    dist = ndimage.distance_transform_edt(~occ) * RES
    free = dist > ZOE.width / 2 + 0.1
    s = cell([ZOE.rear_to_center, 0.0])
    seen = np.zeros_like(free)
    if not free[s]:
        # start squeezed by labels next to the car: seed from the nearest clear cell within 1 m
        ii, jj = np.nonzero(free)
        d = np.hypot(ii - s[0], jj - s[1])
        if not len(d) or d.min() * RES > 1.0:
            return seen, dist
        s = (ii[d.argmin()], jj[d.argmin()])
    q = deque([s])
    seen[s] = True
    n = free.shape[0]
    while q:
        i, j = q.popleft()
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                a, b = i + di, j + dj
                if 0 <= a < n and 0 <= b < n and free[a, b] and not seen[a, b]:
                    seen[a, b] = True
                    q.append((a, b))
    return seen, dist


def line_clearance(dist, a, b, step=0.2):
    n = max(2, int(np.hypot(*(b - a)) / step))
    pts = a + np.linspace(0, 1, n)[:, None] * (b - a)
    return float(min(dist[cell(p)] for p in pts))


def inside(g):
    return bool((np.abs(g) <= HALF - GOAL_MARGIN).all())


def make_goals(kind, occ, seen_obs, goal, track, seed, n=2):
    """List of (goal xy, tag, straight-line clearance in m) for one scenario."""
    if kind == "recorded":
        return [(np.asarray(goal, float), "rec", np.nan)]
    reach, dist = reachable(occ)
    c0 = np.array([ZOE.rear_to_center, 0.0])
    ok = lambda g: inside(g) and reach[cell(g)] and seen_obs[cell(g)]
    out = []
    if kind == "offset":
        h = track[-1, 2]
        fwd, left = np.array([np.cos(h), np.sin(h)]), np.array([-np.sin(h), np.cos(h)])
        d = np.hypot(*(goal - c0))
        rng = np.random.default_rng(seed)
        for tag, base in (("4s", goal), ("8s", goal + d * fwd)):
            sides = [1, -1] if rng.random() < 0.5 else [-1, 1]
            for s in sides:
                g = base + s * LANE * left
                if ok(g):
                    out.append((g, f"{tag}{'L' if s > 0 else 'R'}", line_clearance(dist, c0, g)))
                    break
        return out
    if kind == "sampled":
        rng = np.random.default_rng(seed)
        r = rng.uniform(10, 25, 300)
        th = rng.uniform(-np.pi / 3, np.pi / 3, 300)
        cand = [c0 + ri * np.array([np.cos(t), np.sin(t)]) for ri, t in zip(r, th)]
        near, far = [], []
        for g in cand:
            if ok(g):
                lc = line_clearance(dist, c0, g)
                (near if lc <= NEAR else far).append((g, "near" if lc <= NEAR else "far", lc))
        return (near + far)[:n]
    raise ValueError(kind)
