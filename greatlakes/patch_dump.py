"""Insert a dump of per-voxel obstacle probabilities into FBOCC.simple_test.

After FB-OCC converts its softmax to the CVPR2023 (Occ3D) layout, pred_occupancy is
(200, 200, 16, 18): x, y, z, class, with class 17 = free. We save the summed
probability of the obstacle classes (0-10 others/objects, 15 manmade, 16 vegetation)
for every voxel, float16, one file per sample token.
"""
import sys

path = sys.argv[1]
src = open(path).read()
MARK = "# FBOCC_DUMP patch"
if MARK in src:
    print("patch already applied"); sys.exit(0)
anchor = "            if return_raw_occ:\n                pred_occupancy_category = pred_occupancy\n"
assert anchor in src, "anchor not found; FB-BEV changed"
patch = f"""            {MARK}
            import os as _os
            _dump = _os.environ.get('FBOCC_DUMP')
            if _dump:
                _obst = list(range(0, 11)) + [15, 16]
                _p = pred_occupancy[..., _obst].sum(-1).float().cpu().numpy().astype('float16')
                _pf = pred_occupancy[..., 17].float().cpu().numpy().astype('float16')
                _os.makedirs(_dump, exist_ok=True)
                np.savez_compressed(_os.path.join(_dump, img_metas[0]['sample_idx'] + '.npz'),
                                    obstacle=_p, free=_pf)
"""
open(path, "w").write(src.replace(anchor, patch + anchor, 1))
print("patched", path)
