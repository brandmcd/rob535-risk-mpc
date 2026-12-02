"""FB-OCC info file for the 150 nuScenes val scenes, built without LiDAR files.

The stock builder (tools/create_data_bevdet.py) walks every trainval sample and requires
its LiDAR file. The shared copy on Great Lakes has only the val keyframe camera images,
so this script keeps the val samples, skips the file check, and writes the same fields as
the stock builder (cams, poses, ann_infos, scene_token, prev, occ_path).

Run with FB-BEV on the path; ROOT is an absolute dataset folder, so the info file holds
absolute image paths. The test pipeline still loads a point cloud it does not use for
occupancy, so every lidar_path points at DUMMY, a one-point .bin file:
    PYTHONPATH=FB-BEV python val_infos.py ROOT OUT.pkl DUMMY
"""
import pickle
import sys

import mmcv
import numpy as np
from nuscenes import NuScenes
from nuscenes.utils import splits

import tools.create_data_bevdet as cdb
from tools.data_converter import nuscenes_converter as conv

root, out, dummy = sys.argv[1:4]
np.zeros((1, 5), np.float32).tofile(dummy)
nusc = NuScenes("v1.0-trainval", root, verbose=True)
val_names = set(splits.val)
val_tokens = {s["token"] for s in nusc.scene if s["name"] in val_names}
nusc.sample = [s for s in nusc.sample if s["scene_token"] in val_tokens]
nusc._token2ind["sample"] = {s["token"]: i for i, s in enumerate(nusc.sample)}   # get() indexes by position
print(len(val_tokens), "val scenes,", len(nusc.sample), "samples", flush=True)

mmcv.check_file_exist = lambda *a, **k: None
conv.mmcv.check_file_exist = mmcv.check_file_exist
_, infos = conv._fill_trainval_infos(nusc, set(), val_tokens, test=False, max_sweeps=0)

for info in infos:
    sample = nusc.get("sample", info["token"])
    anns = []
    for tok in sample["anns"]:
        a = nusc.get("sample_annotation", tok)
        v = nusc.box_velocity(tok)
        a["velocity"] = np.zeros(3) if np.any(np.isnan(v)) else v
        anns.append(a)
    info["ann_infos"] = anns
    info["ann_infos"] = cdb.get_gt(info)
    info["scene_token"] = sample["scene_token"]
    name = nusc.get("scene", sample["scene_token"])["name"]
    info["scene_name"] = name
    info["prev"] = sample["prev"]
    info["lidar_path"] = dummy
    info["occ_path"] = f"{root}/gts/{name}/{info['token']}"

with open(out, "wb") as f:
    pickle.dump(dict(infos=infos, metadata=dict(version="v1.0-trainval")), f)
print("wrote", len(infos), "infos to", out)
