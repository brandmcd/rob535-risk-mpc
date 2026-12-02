#!/bin/bash
#SBATCH --job-name=rmpc-lowtau
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --ntasks=4
#SBATCH --cpus-per-task=16
#SBATCH --mem-per-cpu=4G
#SBATCH --time=03:00:00
#SBATCH --output=%x-%j.log
# Baselines at thresholds below 0.05 on the sampled goals. Temperature scaling with T near 2.5 maps the raw
# threshold 0.05 to about 0.24 on the calibrated map, so these settings cover the cautious end of the
# baselines' range that the main sweep left out.
set -uo pipefail
cd ~/rmpc
export OMP_NUM_THREADS=1
R="venv/bin/python experiments/run_nusc.py --goals sampled --modes sparrows,armtd --workers 15"
V="--data data/stage2_val/samples.npz --pred data/stage2_val/pred_fbocc_max.npz --scale results/fbocc_val/path_scale.json --stride 3"
mkdir -p results/lowtau
srun --nodes=1 --ntasks=1 --exclusive $R $V --taus 0.02,0.01 --out results/lowtau/val_a.csv &
srun --nodes=1 --ntasks=1 --exclusive $R $V --taus 0.005,0.002 --out results/lowtau/val_b.csv &
srun --nodes=1 --ntasks=1 --exclusive $R --data data/stage2/samples.npz --pred data/stage2/pred.npz --scale results/path_scale.json \
  --taus 0.02,0.01,0.005,0.002 --out results/lowtau/mini_lidar.csv &
srun --nodes=1 --ntasks=1 --exclusive $R --data data/stage2/samples.npz --pred data/stage2/pred_fbocc_max.npz --scale results/fbocc/path_scale.json \
  --taus 0.02,0.01,0.005,0.002 --out results/lowtau/mini_fbocc.csv &
wait
echo done $(date +%T)
