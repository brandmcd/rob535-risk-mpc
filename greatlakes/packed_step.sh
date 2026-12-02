#!/bin/bash
# One node's share of a packed val job: runs specs k, k+N, k+2N, ... of SPECS in turn.
# A spec is goal:i with goal in recorded/offset/sampled and i the setting index of val_plan.sbatch.
set -uo pipefail
k=$1; N=$2; read -ra S <<< "$3"; W=${4:-35}
DELTAS=(0.02 0.05 0.1 0.15 0.2 0.3 0.5)
TAUS=(0.05 0.1 0.15 0.2 0.3 0.4 0.5 0.7)
export OMP_NUM_THREADS=1
cd ~/rmpc
for ((j = k; j < ${#S[@]}; j += N)); do
  g=${S[$j]%%:*}; i=${S[$j]##*:}
  if [ $i -lt 7 ]; then A="--modes risk --deltas ${DELTAS[$i]}"; else A="--modes sparrows,armtd --taus ${TAUS[$((i-7))]}"; fi
  if [ $g = recorded ]; then O=results/fbocc_val/parts/nusc_$i.csv; X=""; else O=results/fbocc_val_goals_$g/parts/nusc_$i.csv; X="--goals $g --stride 3"; fi
  echo "[$(hostname) $(date +%T)] start $g:$i"
  venv/bin/python experiments/run_nusc.py --data data/stage2_val/samples.npz --pred data/stage2_val/pred_fbocc_max.npz \
    --scale results/fbocc_val/path_scale.json --workers $W $A $X --out $O.tmp > logs/packed_${g}_$i.log 2>&1 \
    && mv $O.tmp $O && echo "[$(hostname) $(date +%T)] done $g:$i" || echo "[$(hostname) $(date +%T)] FAILED $g:$i"
done
