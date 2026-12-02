#!/bin/bash
#SBATCH --job-name=fbocc-val
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=spgpu,gpu
#SBATCH --gpus=1
#SBATCH --cpus-per-task=8
#SBATCH --mem=48G
#SBATCH --time=03:00:00
#SBATCH --output=%x-%j.log
# FB-OCC inference on the 150 nuScenes val scenes (camera keyframes from the shared copy).
# Writes $D/<sample_token>.npz per keyframe. val_infos.pkl comes from val_infos.sbatch.
set -euo pipefail
W=${W:-/scratch/rob535_navarch565_f26_class_root/rob535_navarch565_f26_class/brandmcd}
F=$HOME/fbocc
D=$W/dump_val
cd "$F/FB-BEV"
module load cuda/11.3.0
nvidia-smi --query-gpu=name,memory.total --format=csv
export FBOCC_DUMP=$D PYTHONPATH=.
CFG=occupancy_configs/fb_occ/fbocc-r50-cbgs_depth_16f_16x4_20e.py
C=occupancy_configs/fb_occ/valfull.py
sed -e "s#^occupancy_path = .*#occupancy_path = '$W/nusc/gts'#" \
    -e "s#data_root + 'bevdetv2-nuscenes_infos_val.pkl'#'$W/val_infos.pkl'#" $CFG > $C
$F/env/bin/python tools/test.py $C ckpts/fbocc-r50-cbgs_depth_16f_16x4_20e.pth --eval mIoU 2>&1 | grep -v Warning | tail -40
echo "files: $(ls $D | wc -l)"
