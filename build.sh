#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

export PATH="$HOME/.blood/bin:$PATH"
export BLOOD_CC="${BLOOD_CC:-clang-19}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-/usr/lib/llvm-19/bin/wasm-ld}"

mkdir -p build
blood build bloodforge.client --target wasm32-unknown-unknown --emit cdylib -o web/bloodforge.wasm
blood build bloodforge.main -o build/bloodforge-server
echo "built web/bloodforge.wasm and build/bloodforge-server"
