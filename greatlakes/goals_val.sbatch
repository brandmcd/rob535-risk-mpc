#!/bin/bash
#SBATCH --job-name=rmpc-goals-val
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --cpus-per-task=36
#SBATCH --mem=60G
#SBATCH --time=04:00:00
#SBATCH --array=0-29
#SBATCH --output=%x-%A_%a.log
# Harder goals on the 150 val scenes with FB-OCC: tasks 0-14 offset, 15-29 sampled; within
# each, 0-6 are the risk MPC deltas and 7-14 the baseline taus (as val_plan.sbatch).
# Every third usable scenario: neighboring keyframes are 0.5 s apart and the account runs two jobs at once.
set -euo pipefail
cd ~/rmpc
export OMP_NUM_THREADS=1
DELTAS=(0.02 0.05 0.1 0.15 0.2 0.3 0.5)
TAUS=(0.05 0.1 0.15 0.2 0.3 0.4 0.5 0.7)
t=$SLURM_ARRAY_TASK_ID
if [ $t -lt 15 ]; then g=offset; else g=sampled; fi
i=$((t % 15))
if [ $i -lt 7 ]; then A="--modes risk --deltas ${DELTAS[$i]}"; else A="--modes sparrows,armtd --taus ${TAUS[$((i-7))]}"; fi
venv/bin/python experiments/run_nusc.py --data data/stage2_val/samples.npz --pred data/stage2_val/pred_fbocc_max.npz \
  --scale results/fbocc_val/path_scale.json --goals $g --stride 3 --workers 35 $A --out results/fbocc_val_goals_$g/parts/nusc_$i.csv
