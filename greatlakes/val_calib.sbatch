#!/bin/bash
#SBATCH --job-name=rmpc-val-calib
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --cpus-per-task=36
#SBATCH --mem=80G
#SBATCH --time=01:00:00
#SBATCH --output=%x-%j.log
# FB-OCC val predictions -> pred npz (5 folds over val scenes), cell and path calibration.
set -euo pipefail
W=/scratch/rob535_navarch565_f26_class_root/rob535_navarch565_f26_class/brandmcd
cd ~/rmpc
export OMP_NUM_THREADS=1
S=data/stage2_val/samples.npz F=data/stage2_val/pred_fbocc_max.npz R=results/fbocc_val
venv/bin/python experiments/fbocc_to_pred.py $W/dump_val --data $S --out $F --agg max --kfold 5
venv/bin/python experiments/calib_nusc.py --data $S --pred $F --results $R
venv/bin/python experiments/path_calib.py --data $S --pred $F --results $R --workers 35
