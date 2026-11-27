#!/usr/bin/env bash
set -euo pipefail

# PISTON_URL may be a bare origin or end in /api/v2; use the origin here.
PISTON_URL="${PISTON_URL:-http://localhost:2000}"
PISTON_URL="${PISTON_URL%/}"
PISTON_URL="${PISTON_URL%/api/v2}"

install_package() {
  local language="$1"
  local version="$2"
  echo "Installing ${language} ${version} from ${PISTON_URL}"
  curl -fsS -X POST "${PISTON_URL}/api/v2/packages" \
    -H "Content-Type: application/json" \
    -d "{\"language\":\"${language}\",\"version\":\"${version}\"}"
  echo
}

install_package python 3.10.0
install_package node 18.15.0

echo "Installed runtimes:"
curl -fsS "${PISTON_URL}/api/v2/runtimes"
echo
