#!/usr/bin/env bash
# Spike A — React Router resolves app/ relative to the Vite config file, so the
# override config has to sit in the repo root for the duration of the build.
set -euo pipefail
cd "$(dirname "$0")/../../.."
cp spikes/remix-v3/runtime/vite.shared-graph.config.js vite.spike.config.js
trap 'rm -f vite.spike.config.js' EXIT
npx react-router build --config vite.spike.config.js
