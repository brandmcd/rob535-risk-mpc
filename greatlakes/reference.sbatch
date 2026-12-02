#!/bin/bash
#SBATCH --job-name=rmpc-ref
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --ntasks=2
#SBATCH --cpus-per-task=16
#SBATCH --mem-per-cpu=4G
#SBATCH --time=02:00:00
#SBATCH --output=%x-%j.log
# Reference runs on the val sampled goals: (0) both baselines planning on the Occ3D labels themselves,
# (1) plain MPC with no collision constraint (SPARROWS-style at tau = 1 marks no cell as an obstacle).
set -uo pipefail
cd ~/rmpc
export OMP_NUM_THREADS=1
D=data/stage2_val
venv/bin/python greatlakes/make_oracle_pred.py $D/samples.npz $D/pred_fbocc_max.npz $D/pred_oracle.npz
C="venv/bin/python experiments/run_nusc.py --data $D/samples.npz --scale results/fbocc_val/path_scale.json --goals sampled --stride 3 --workers 15"
srun --nodes=1 --ntasks=1 --exclusive $C --pred $D/pred_oracle.npz --modes sparrows,armtd --taus 0.5 \
  --out results/ref_val_sampled/oracle.csv &
srun --nodes=1 --ntasks=1 --exclusive $C --pred $D/pred_fbocc_max.npz --modes sparrows --taus 1.0 \
  --out results/ref_val_sampled/plain.csv &
wait
echo done $(date +%T)
