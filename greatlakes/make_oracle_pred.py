"""Ground-truth 'prediction' for a reference run: logits of +10 on Occ3D obstacle cells and -10 elsewhere,
so a threshold planner plans on the labels themselves (the known-obstacle setting of ARMTD and SPARROWS)."""
import sys
import numpy as np
data, pred, out = sys.argv[1:4]
s, p = np.load(data), np.load(pred)
logits = np.where(s["occ"], 10.0, -10.0).astype(np.float16)
np.savez_compressed(out, logits=logits, fold=p["fold"], T=np.ones_like(p["T"]))
print("wrote", out, logits.shape)
