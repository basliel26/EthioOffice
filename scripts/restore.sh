#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <snapshot_dir> [--yes]"
  exit 1
fi

SNAPSHOT_DIR="$1"
CONFIRM="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}/../backend"

if [ "${CONFIRM}" = "--yes" ]; then
  python3 -m app.cli.backup_restore restore "${SNAPSHOT_DIR}" --yes
else
  python3 -m app.cli.backup_restore verify "${SNAPSHOT_DIR}"
  echo "Verification passed. Re-run with --yes to restore over target database and storage."
fi
