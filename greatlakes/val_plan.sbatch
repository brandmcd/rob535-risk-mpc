#!/bin/bash
#SBATCH --job-name=rmpc-val-plan
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --cpus-per-task=36
#SBATCH --mem=60G
#SBATCH --time=03:00:00
#SBATCH --array=0-14
#SBATCH --output=%x-%A_%a.log
# One planner setting per array task: tasks 0-6 are the risk MPC deltas (all three
# variants), 7-14 are the SPARROWS- and ARMTD-style taus. Merge the parts afterwards.
set -euo pipefail
cd ~/rmpc
export OMP_NUM_THREADS=1
DELTAS=(0.02 0.05 0.1 0.15 0.2 0.3 0.5)
TAUS=(0.05 0.1 0.15 0.2 0.3 0.4 0.5 0.7)
R=results/fbocc_val
i=$SLURM_ARRAY_TASK_ID
if [ $i -lt 7 ]; then A="--modes risk --deltas ${DELTAS[$i]}"; else A="--modes sparrows,armtd --taus ${TAUS[$((i-7))]}"; fi
venv/bin/python experiments/run_nusc.py --data data/stage2_val/samples.npz --pred data/stage2_val/pred_fbocc_max.npz \
  --scale $R/path_scale.json --workers 35 $A --out $R/parts/nusc_$i.csv
