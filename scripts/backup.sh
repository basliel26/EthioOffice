#!/usr/bin/env bash
set -euo pipefail

OUTPUT_DIR="${1:-../backups}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}/../backend"

python3 -m app.cli.backup_restore backup --output-dir "${OUTPUT_DIR}"
