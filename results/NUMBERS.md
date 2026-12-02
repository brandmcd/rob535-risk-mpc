# Numbers for the report and poster (Dec 2, 2026, 1:40 AM)

Source files: `results/summary.json`, `results/compare.json`, `results/syn1000/`, `results/nusc.csv`, `results/fbocc/nusc.csv`.

## What changed since the text in main.tex

1. Synthetic roads: 1,000 maps (was 200), denser settings, and both baselines on miscalibrated maps.
2. nuScenes labels: isolated one-layer, one-cell obstacle labels are dropped (`rmpc/nusc.py` `solid()`). All 35 previously counted collisions were one such label on a painted lane line in scene-0655 (`figures/phantom_label.png`). 1.6% of obstacle cells are removed.
3. nuScenes scenarios: 96 usable (was 91); 52 in scenes FB-OCC never trained on (0103, 0916).
4. No planner collides on nuScenes: 0 of 7,104 runs (96 scenarios x 37 settings x 2 networks). Per setting, 0/96 gives a 95% Wilson upper bound of 3.85%.

## Synthetic roads (1,000 maps), true collision probability and goal reach

| Planner | Setting | True risk | Reach |
|---|---|---|---|
| Risk MPC | δ = 0.01 / 0.05 / 0.1 / 0.2 / 0.3 | 0.23% / 0.77% / 1.41% / 2.73% / 3.52% | 56% / 80% / 89% / 96% / 99% |
| SPARROWS-style | τ = 0.05 / 0.1 / 0.2 / 0.3 / 0.5 | 0.57% / 1.87% / 7.16% / 15.0% / 34.7% | 95% / 96% / 97% / 99% / 100% |
| ARMTD-style | τ = 0.05 / 0.1 / 0.2 / 0.3 / 0.5 | 1.13% / 2.13% / 7.29% / 14.9% / 34.4% | 94% / 96% / 98% / 99% / 100% |

The risk MPC's true risk is under δ at every setting.

Goal reach at equal true risk, risk MPC minus SPARROWS (paired bootstrap over maps, 95% CI):
- 1% risk: −12 points (−15 to −9)
- 2% risk: −4 points (−6 to −2)
- 3% risk: +1 point (−1 to +2)

ARMTD gives the same picture (2%: −3 points, −6 to −1).

## Miscalibrated synthetic maps (no correction), true risk

| Planner | Overconfident (T = 0.5) | Calibrated | Underconfident (T = 2) | Overconfident, corrected |
|---|---|---|---|---|
| Risk MPC δ = 0.05 | 4.67% | 0.77% | 0.03% | 0.63% |
| SPARROWS τ = 0.1 | 10.5% | 1.87% | 0.16% | 2.36% |
| SPARROWS τ = 0.3 | 23.8% | 15.0% | 4.55% | 15.7% |
| ARMTD τ = 0.1 | 10.7% | 2.13% | 1.30% | 2.66% |
| ARMTD τ = 0.3 | 23.7% | 14.9% | 4.83% | 15.7% |

Fitted correction temperatures: 1.89 for T = 0.5 maps, 0.47 for T = 2 maps.

## nuScenes, 96 scenarios, goal reach (no collisions anywhere)

LiDAR U-Net:

| δ | 0.02 | 0.05 | 0.1 | 0.15 | 0.2 | 0.3 | 0.5 |
|---|---|---|---|---|---|---|---|
| Risk MPC, raw map, ℓ = 4 m | 0% | 14% | 45% | 56% | 64% | 89% | 99% |
| Risk MPC, temperature | 3% | 18% | 29% | 68% | 85% | 97% | 99% |
| Risk MPC, temperature + path scale | 6% | 20% | 64% | 78% | 95% | 98% | 100% |

| τ | 0.05 | 0.1 | 0.15 | 0.2 | 0.3 | 0.4 | 0.5 | 0.7 |
|---|---|---|---|---|---|---|---|---|
| SPARROWS-style | 58% | 90% | 92% | 95% | 99% | 100% | 99% | 100% |
| ARMTD-style | 54% | 89% | 91% | 94% | 98% | 99% | 99% | 100% |

FB-OCC: risk MPC with path scale reaches 16 / 50 / 62 / 64 / 68 / 75 / 95% at δ = 0.02 … 0.5; temperature only 0 / 0 / 4 / 20 / 26 / 45 / 60%; SPARROWS 59–78%, ARMTD 50–70% across τ = 0.05 … 0.7.

## Calibration (nuScenes, filtered labels)

- Cell ECE, LiDAR: 0.028 raw, 0.028 temperature-scaled. FB-OCC: 0.109 raw, 0.074 temperature-scaled.
- Path ECE over 5,760 rollouts, LiDAR: 0.088 raw, 0.076 temperature, 0.057 with path scale. FB-OCC: 0.275, 0.343, 0.244.
- Fitted correlation length: about 6.0 m (LiDAR), about 32 m (FB-OCC).

## Claims to change in main.tex

- Drop "the baselines' collision rate follows τ on nuScenes": nothing collides there. The τ-vs-risk claim stands on the synthetic roads only (1,000 maps).
- nuScenes now shows progress: with the fitted path scale the risk MPC reaches the goal as often as the baselines at δ = 0.2 (95% vs 95%), with temperature scaling alone it reaches 85%, and on FB-OCC the path scale lifts δ = 0.2 from 26% to 68%.
- Add the miscalibration comparison: an overconfident map pushes SPARROWS at τ = 0.1 from 1.9% to 10.5% true risk; the risk MPC at δ = 0.05 rises to 4.7%, still under its budget.
- Add the label-speck filter to the data paragraph, with the phantom label as the reason.
- All "91 scenarios" become 96; "83 clean" becomes 52; the 2/91 collision figures are gone.
