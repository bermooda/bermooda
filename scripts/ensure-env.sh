#!/usr/bin/env bash
# Ensure .env exists for local setup (the database needs DATABASE_URL).
# Copies from .env.example when missing, with a random BETTER_AUTH_SECRET; never
# overwrites an existing .env.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  exit 0
fi

if [[ ! -f .env.example ]]; then
  echo "ensure-env: missing .env.example; cannot create .env" >&2
  exit 1
fi

secret="$(node -p 'crypto.randomBytes(32).toString("hex")')"
sed "s/^BETTER_AUTH_SECRET=.*/BETTER_AUTH_SECRET=${secret}/" .env.example > .env
echo "Created .env from .env.example"
