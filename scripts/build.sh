#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
rm -rf dist
mkdir -p dist/server dist/.openai
node scripts/embed.mjs
cp .openai/hosting.json dist/.openai/hosting.json
cp -R drizzle dist/drizzle
