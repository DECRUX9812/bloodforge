#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

export PATH="$HOME/.blood/bin:$PATH"
export BLOOD_CC="${BLOOD_CC:-clang-19}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-/usr/lib/llvm-19/bin/wasm-ld}"

mkdir -p build
blood build oriel.client --target wasm32-unknown-unknown --emit cdylib -o web/oriel.wasm
blood build oriel.main -o build/oriel-server
echo "built web/oriel.wasm and build/oriel-server"
