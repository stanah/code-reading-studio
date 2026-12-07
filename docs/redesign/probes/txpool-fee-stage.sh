#!/bin/sh
# usage: sh docs/redesign/probes/txpool-fee-stage.sh [empty work directory]
# Copies the pinned Reth tree (reading-target.json) into the work directory, appends txpool-fee-stage.rs to the copy's
# crates/transaction-pool/src/pool/txpool.rs, and runs its tests. targets/reth is only read. Needs cargo and crates.io.
set -eu
root=$(cd "$(dirname "$0")/../../.." && pwd)
commit=$(node -p "require('$root/reading-target.json').commit")
work=${1:-$(mktemp -d)}
git -C "$root/targets/reth" archive "$commit" | tar -x -C "$work"
cat "$root/docs/redesign/probes/txpool-fee-stage.rs" >> "$work/crates/transaction-pool/src/pool/txpool.rs"
cd "$work"
cargo test -p reth-transaction-pool --lib stage_experiment -- --nocapture --test-threads=1
