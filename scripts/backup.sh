#!/usr/bin/env bash
# Encrypted dump of the game tables. Needs DATABASE_URL and BACKUP_PASSPHRASE.
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL}" "${BACKUP_PASSPHRASE:?set BACKUP_PASSPHRASE}"
out="${1:-backups/snake-arena-$(date -u +%Y%m%d-%H%M%S).dump.gpg}"
mkdir -p "$(dirname "$out")"
pg_dump --format=custom --schema=public --no-owner "$DATABASE_URL" \
  | gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase-fd 3 --output "$out" 3<<<"$BACKUP_PASSPHRASE"
echo "$out"
