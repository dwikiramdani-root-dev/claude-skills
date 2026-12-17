#!/usr/bin/env bash
# macOS/Linux entry point. Usage: ./install.sh [--dry-run] [--local] [--skip-deps]
set -euo pipefail
command -v node >/dev/null || { echo 'Node.js 18+ is required.' >&2; exit 1; }
command -v claude >/dev/null || { echo 'Claude Code (claude) is required.' >&2; exit 1; }
exec node "$(cd "$(dirname "$0")" && pwd)/install/install.mjs" "$@"
