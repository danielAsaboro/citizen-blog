#!/bin/sh
# Rebuilds assets/semaphore/semaphore-16.wcd, the witness graph the native
# prover (iden3 circom-witnesscalc) runs on the iPad. Only needed when the
# Semaphore circuit version changes; the graph is checked in.
#
# The graph format must match the witnesscalc library inside the
# CircomWitnesscalc pod (0.0.1-alpha.3, built on ark 0.4). Graphs from newer
# build-circuit versions make it panic, so this pins the last commit before
# witnesscalc moved to ark 0.5.
#
# Needs cargo and protobuf (brew install protobuf). Works in a temp folder.
set -e

SEMAPHORE=4.14.5
WITNESSCALC=bfa64ea
HERE=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d)
cd "$WORK"

git clone https://github.com/iden3/circom-witnesscalc.git
(cd circom-witnesscalc && git checkout "$WITNESSCALC" && git submodule update --init --recursive && cargo build --release --bin build-circuit)

npm pack "@semaphore-protocol/circuits@$SEMAPHORE" >/dev/null
tar xzf "semaphore-protocol-circuits-$SEMAPHORE.tgz"
(cd package && npm install --ignore-scripts --omit=dev >/dev/null)

circom-witnesscalc/target/release/build-circuit "$HERE/assets/semaphore/main16.circom" "$HERE/assets/semaphore/semaphore-16.wcd" \
  -l package/src -l package/node_modules/circomlib/circuits -l package/node_modules/@zk-kit/binary-merkle-root.circom/src

rm -rf "$WORK"
