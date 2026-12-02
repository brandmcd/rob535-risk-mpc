#!/bin/bash
# One-time FB-OCC setup on a Great Lakes login node. Everything lives under $W.
# Usage: bash setup.sh   (safe to rerun; finished steps are skipped)
set -euo pipefail
W=${W:-$HOME/fbocc}
mkdir -p "$W" && cd "$W"
log() { echo "[$(date +%H:%M:%S)] $*"; }

# 1. Python 3.8 env via micromamba (no system conda needed)
if [ ! -x bin/micromamba ]; then
  log "micromamba"
  curl -Ls https://micro.mamba.pm/api/micromamba/linux-64/latest | tar -xj bin/micromamba
fi
export MAMBA_ROOT_PREFIX=$W/mamba
if [ ! -x env/bin/python ]; then
  log "env"
  bin/micromamba create -y -p "$W/env" -c conda-forge python=3.8 pip >/dev/null
fi
PY=$W/env/bin/python
PIP="$PY -m pip install -q --no-cache-dir"

# 2. torch 1.12.1 + cu113, mmcv-full 1.6.0 (1.5.2 has no CUDA wheel for torch 1.12), mmdet 2.24, mmseg 0.24 (FB-BEV docs/install.md)
if ! $PY -c "import mmcv.ops" 2>/dev/null; then
  log "torch"
  $PIP torch==1.12.1+cu113 torchvision==0.13.1+cu113 --extra-index-url https://download.pytorch.org/whl/cu113
  log "mmcv-full"
  $PIP mmcv-full==1.6.0 -f https://download.openmmlab.com/mmcv/dist/cu113/torch1.12.0/index.html
  $PIP mmdet==2.24.0 mmsegmentation==0.24.0 "numpy<1.24" "yapf==0.40.1" "setuptools<60" \
       nuscenes-devkit==1.1.10 "numba<0.57" lyft_dataset_sdk "networkx<3" trimesh==2.35.39 \
       scikit-image tensorboard einops timm "pillow<10" spconv-cu113
fi

# 3. FB-BEV source; its bundled mmdet3d builds CUDA ops
if [ ! -d FB-BEV ]; then
  log "clone FB-BEV"
  git clone -q https://github.com/NVlabs/FB-BEV.git
  # 832bd81 is the commit before the TensorRT merge, whose custom_ops modules were never committed
  git -C FB-BEV checkout -q 832bd81
fi
cd FB-BEV
# check for the compiled op, not the import: the source tree imports without it
if ! ls mmdet3d/ops/bev_pool_v2/*.so >/dev/null 2>&1; then
  log "build FB-BEV (CUDA ops, ~10-20 min)"
  module load cuda/11.3.0 gcc/8.2.0
  export FORCE_CUDA=1 TORCH_CUDA_ARCH_LIST="7.0;8.6" MAX_JOBS=4
  $PY -m pip install -q --no-build-isolation -e . > "$W/build.log" 2>&1 || { tail -40 "$W/build.log"; exit 1; }
fi

# 4. Patch: dump per-voxel obstacle probabilities when FBOCC_DUMP is set
$PY "$W/patch_dump.py" mmdet3d/models/fbbev/detectors/fbocc.py

# 5. Checkpoint
mkdir -p ckpts
[ -s ckpts/fbocc-r50-cbgs_depth_16f_16x4_20e.pth ] || { log "checkpoint"; \
  curl -sSfL -o ckpts/fbocc-r50-cbgs_depth_16f_16x4_20e.pth \
  https://github.com/zhiqi-li/storage/releases/download/v1.0/fbocc-r50-cbgs_depth_16f_16x4_20e.pth; }

# 6. nuScenes mini, full (cameras, sweeps, LiDAR), ~4 GB
mkdir -p data/nuscenes
if [ ! -d data/nuscenes/samples/CAM_FRONT ]; then
  log "nuScenes mini download"
  curl -sSfL https://d36yt3mvayqw5m.cloudfront.net/public/v1.0/v1.0-mini.tgz | tar xz -C data/nuscenes
fi
# Occ3D gts for mini are copied in from the VPS to $W/gts
[ -e data/nuscenes/gts ] || ln -s "$W/gts" data/nuscenes/gts

# 7. Info files for mini (both splits, so all 10 scenes get predictions)
if [ ! -s data/nuscenes/bevdetv2-nuscenes_infos_val.pkl ]; then
  log "info pkls"
  sed "s/^VERSION *= *'v1.0-trainval'/VERSION = 'v1.0-mini'/" tools/create_data_bevdet.py > tools/create_data_bevdet_mini.py
  PYTHONPATH=. $PY tools/create_data_bevdet_mini.py > "$W/create_data.log" 2>&1 || { tail -30 "$W/create_data.log"; exit 1; }
fi
log "setup done"
ls -la data/nuscenes/*.pkl ckpts
