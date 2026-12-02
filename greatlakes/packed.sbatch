#!/bin/bash
#SBATCH --job-name=rmpc-packed
#SBATCH --account=rob535_navarch565_f26_class
#SBATCH --partition=standard
#SBATCH --cpus-per-task=16
#SBATCH --mem-per-cpu=4G
#SBATCH --time=03:00:00
#SBATCH --output=%x-%j.log
# Several val settings in one job (the class account runs two jobs at a time, any size).
# One task per setting, placed wherever 16 cores are free, so it does not wait for whole nodes.
# Usage: SPECS="sampled:0 sampled:1 ..." sbatch --ntasks=<number of specs> greatlakes/packed.sbatch
set -uo pipefail
cd ~/rmpc
mkdir -p logs
N=$SLURM_NTASKS
for ((k = 0; k < N; k++)); do
  srun --nodes=1 --ntasks=1 --cpus-per-task=$SLURM_CPUS_PER_TASK --exclusive \
    bash greatlakes/packed_step.sh $k $N "$SPECS" $((SLURM_CPUS_PER_TASK - 1)) &
done
wait
echo "all steps finished $(date +%T)"
