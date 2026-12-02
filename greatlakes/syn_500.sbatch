#!/bin/bash
#SBATCH --job-name=rmpc-syn500
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --nodes=1
#SBATCH --cpus-per-task=36
#SBATCH --mem=60G
#SBATCH --time=03:00:00
#SBATCH --output=%x-%j.log
# 500 synthetic maps: dense delta/tau grids and both baselines on miscalibrated maps.
cd ~/rmpc
export OMP_NUM_THREADS=1
venv/bin/python experiments/run_synthetic.py --seed0 500 --maps 500 --workers 35 \
  --deltas 0.01,0.02,0.05,0.1,0.15,0.2,0.3 --taus 0.05,0.1,0.15,0.2,0.3,0.4,0.5 --miscal-taus 0.1,0.3 \
  --out results/syn1000/synthetic_500.csv
