#!/bin/bash
#SBATCH --job-name=rmpc-nusc-v2
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --nodes=1
#SBATCH --cpus-per-task=36
#SBATCH --mem=60G
#SBATCH --time=02:00:00
#SBATCH --output=%x-%j.log
# Stage 2 on the speck-filtered labels (rmpc/nusc.py solid()), both networks, all settings.
set -e
cd ~/rmpc
export OMP_NUM_THREADS=1
PY=venv/bin/python
for net in lidar fbocc; do
  if [ $net = lidar ]; then F=data/stage2/pred.npz; else F=data/stage2/pred_fbocc_max.npz; fi
  R=results/v2/$net
  echo "== $net calib $(date +%T)"
  $PY experiments/calib_nusc.py --pred $F --results $R
  echo "== $net path calib $(date +%T)"
  $PY experiments/path_calib.py --pred $F --results $R --workers 35
  echo "== $net planners $(date +%T)"
  $PY experiments/run_nusc.py --pred $F --scale $R/path_scale.json --workers 35 \
    --deltas 0.02,0.05,0.1,0.15,0.2,0.3,0.5 --taus 0.05,0.1,0.15,0.2,0.3,0.4,0.5,0.7 --out $R/nusc.csv
done
echo "== done $(date +%T)"
