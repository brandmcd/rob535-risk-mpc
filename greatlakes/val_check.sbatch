#!/bin/bash
#SBATCH --job-name=rmpc-val-check
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --cpus-per-task=36
#SBATCH --mem=120G
#SBATCH --time=02:00:00
#SBATCH --output=%x-%j.log
# Replay the colliding val runs and classify what they hit (collision_check.py).
# Usage: sbatch greatlakes/val_check.sbatch <run folder under results/, e.g. fbocc_val_goals_sampled>
set -euo pipefail
cd ~/rmpc
export OMP_NUM_THREADS=1
R=results/$1
venv/bin/python -c "import glob, pandas as pd, sys; pd.concat([pd.read_csv(p) for p in sorted(glob.glob(sys.argv[1] + '/parts/nusc_*.csv'))]).to_csv(sys.argv[1] + '/nusc.csv', index=False)" $R
venv/bin/python experiments/collision_check.py $R/nusc.csv --data data/stage2_val/samples.npz --pred data/stage2_val/pred_fbocc_max.npz \
  --scale results/fbocc_val/path_scale.json --occ /scratch/rob535_navarch565_f26_class_root/rob535_navarch565_f26_class/brandmcd/nusc/gts --workers 35 | tail -3
