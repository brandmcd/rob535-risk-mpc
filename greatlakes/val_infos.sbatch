#!/bin/bash
#SBATCH --job-name=fbocc-valinfo
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --cpus-per-task=2
#SBATCH --mem=64G
#SBATCH --time=01:30:00
#SBATCH --output=%x-%j.log
set -euo pipefail
W=${W:-/scratch/rob535_navarch565_f26_class_root/rob535_navarch565_f26_class/brandmcd}
cd $W
PYTHONPATH=$HOME/fbocc/FB-BEV $HOME/fbocc/env/bin/python val_infos.py $W/nusc $W/val_infos.pkl $W/dummy_lidar.bin
