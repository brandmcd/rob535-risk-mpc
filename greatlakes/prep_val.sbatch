#!/bin/bash
#SBATCH --job-name=rmpc-prep-val
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --cpus-per-task=2
#SBATCH --mem=48G
#SBATCH --time=01:30:00
#SBATCH --output=%x-%j.log
# Scenarios for the 150 nuScenes val scenes: Occ3D labels and ego tracks, no LiDAR features.
set -euo pipefail
W=/scratch/rob535_navarch565_f26_class_root/rob535_navarch565_f26_class/brandmcd
cd ~/rmpc
sed 's#^gts/##' $W/occ3d/val_scenes.txt > data/val_scenes.txt
venv/bin/python experiments/prep_nusc.py --root $W/nusc --occ $W/nusc/gts --version v1.0-trainval \
  --scenes data/val_scenes.txt --no_feat --out data/stage2_val/samples.npz
