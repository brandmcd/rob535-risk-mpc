#!/bin/bash
#SBATCH --job-name=fbocc-mini
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=gpu
#SBATCH --gpus=1
#SBATCH --cpus-per-task=4
#SBATCH --mem=32G
#SBATCH --time=02:00:00
#SBATCH --output=%x-%j.log
# FB-OCC inference on all 10 nuScenes mini scenes (mini_val, then mini_train).
# Writes $W/dump/<sample_token>.npz with per-voxel obstacle and free probabilities.
set -euo pipefail
W=${W:-$HOME/fbocc}
cd "$W/FB-BEV"
module load cuda/11.3.0
nvidia-smi --query-gpu=name,memory.total --format=csv
export FBOCC_DUMP=${DUMP:-$W/dump} PYTHONPATH=.
CFG=occupancy_configs/fb_occ/fbocc-r50-cbgs_depth_16f_16x4_20e.py
CK=ckpts/fbocc-r50-cbgs_depth_16f_16x4_20e.pth
for split in val train; do
  echo "== $split $(date +%T)"
  C=occupancy_configs/fb_occ/mini_$split.py
  sed -e "s#^occupancy_path = .*#occupancy_path = '$W/gts'#" \
      -e "s#bevdetv2-nuscenes_infos_val.pkl#bevdetv2-nuscenes_infos_$split.pkl#" $CFG > $C
  $W/env/bin/python tools/test.py $C $CK --eval mIoU 2>&1 | grep -v Warning | tail -40
done
echo "files: $(ls $FBOCC_DUMP | wc -l)  (expect 404)"
