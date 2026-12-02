#!/bin/bash
#SBATCH --job-name=rmpc-indep
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --ntasks=3
#SBATCH --cpus-per-task=16
#SBATCH --mem-per-cpu=4G
#SBATCH --time=03:00:00
#SBATCH --output=%x-%j.log
# Third baseline on the sampled goals: chance-constrained MPC with independent cells (hazard model with a
# one-cell correlation length) on the temperature-scaled map.
set -uo pipefail
cd ~/rmpc
export OMP_NUM_THREADS=1
R="venv/bin/python experiments/run_nusc.py --goals sampled --modes risk --variants indep --deltas 0.02,0.05,0.1,0.15,0.2,0.3,0.5,0.7,0.9 --workers 15"
mkdir -p results/indep
srun --nodes=1 --ntasks=1 --exclusive $R --data data/stage2_val/samples.npz --pred data/stage2_val/pred_fbocc_max.npz \
  --scale results/fbocc_val/path_scale.json --stride 3 --out results/indep/val.csv &
srun --nodes=1 --ntasks=1 --exclusive $R --data data/stage2/samples.npz --pred data/stage2/pred.npz --scale results/path_scale.json \
  --out results/indep/mini_lidar.csv &
srun --nodes=1 --ntasks=1 --exclusive $R --data data/stage2/samples.npz --pred data/stage2/pred_fbocc_max.npz \
  --scale results/fbocc/path_scale.json --out results/indep/mini_fbocc.csv &
wait
echo done $(date +%T)
