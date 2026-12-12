#!/bin/sh
set -eu
if ! command -v aiken >/dev/null; then
  tools_dir=$(mktemp -d)
  curl -fsSL https://github.com/aiken-lang/aiken/releases/download/v1.1.24/aiken-x86_64-unknown-linux-musl.tar.gz -o "$tools_dir/aiken.tar.gz"
  tar -xzf "$tools_dir/aiken.tar.gz" -C "$tools_dir"
  aiken_path=$(find "$tools_dir" -type f -name aiken | head -n 1)
  PATH="$(dirname "$aiken_path"):$PATH"
  export PATH
fi
(cd on-chain && aiken build && cp plutus.json ../blueprint/plutus.json)
cd off-chain
npm run bundle-blueprint
./node_modules/.bin/vite build web
