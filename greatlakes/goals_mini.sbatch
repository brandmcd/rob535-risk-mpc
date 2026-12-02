#!/bin/bash
#SBATCH --job-name=rmpc-goals-mini
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --cpus-per-task=36
#SBATCH --mem=60G
#SBATCH --time=03:00:00
#SBATCH --array=0-3
#SBATCH --output=%x-%A_%a.log
# Harder goals on nuScenes mini: tasks 0-3 = {offset, sampled} x {lidar, fbocc}, all settings.
set -euo pipefail
cd ~/rmpc
export OMP_NUM_THREADS=1
G=(offset offset sampled sampled); N=(lidar fbocc lidar fbocc)
g=${G[$SLURM_ARRAY_TASK_ID]} net=${N[$SLURM_ARRAY_TASK_ID]}
if [ $net = lidar ]; then F=data/stage2/pred.npz; else F=data/stage2/pred_fbocc_max.npz; fi
venv/bin/python experiments/run_nusc.py --pred $F --scale results/v2/$net/path_scale.json --goals $g --workers 35 \
  --deltas 0.02,0.05,0.1,0.15,0.2,0.3,0.5 --taus 0.05,0.1,0.15,0.2,0.3,0.4,0.5,0.7 --out results/goals_$g/$net/nusc.csv
