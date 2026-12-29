#!/usr/bin/env bash
# SQLite backup wrapper for cron / cPanel "Cron Jobs".
# Example cron (daily 02:30 server time):
#   30 2 * * * /home/<user>/computershop/scripts/backup.sh >> /home/<user>/computershop-data/backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."
exec node scripts/backup.mjs "$@"
