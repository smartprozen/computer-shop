#!/usr/bin/env bash
# Server-side deploy/update script. Run on the cPanel server inside the app root,
# or via cPanel → Terminal. Safe to run for first install and updates.
#
#   cd /home/<user>/computershop && bash scripts/deploy.sh
#
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Installing dependencies"
npm ci

echo "==> Building Next.js app"
npm run build

echo "==> Seeding database (idempotent: existing rows are never overwritten)"
npm run seed

echo "==> Restarting Passenger app"
mkdir -p tmp
touch tmp/restart.txt

echo "==> Done. Check: node scripts/healthcheck.mjs"
