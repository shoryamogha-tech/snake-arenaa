#!/usr/bin/env bash
# Restores a backup into RESTORE_URL. It only ever writes into a database with no game tables,
# so it cannot delete or overwrite existing player data.
set -euo pipefail
: "${RESTORE_URL:?set RESTORE_URL}" "${BACKUP_PASSPHRASE:?set BACKUP_PASSPHRASE}"
file="${1:?usage: restore.sh backup.dump.gpg}"
existing=$(psql "$RESTORE_URL" -Atc "select count(*) from pg_tables where schemaname='public'")
if [ "$existing" != "0" ]; then
  echo "Refusing: the target already has $existing tables. Use an empty database." >&2
  exit 1
fi
plain=$(mktemp)
list=$(mktemp)
trap 'rm -f "$plain" "$list"' EXIT
gpg --batch --quiet --yes --decrypt --passphrase-fd 3 --output "$plain" "$file" 3<<<"$BACKUP_PASSPHRASE"
# The target already has a "public" schema, so skip creating it again.
pg_restore --list "$plain" | grep -vE " SCHEMA - public " > "$list"
pg_restore --no-owner --single-transaction --use-list="$list" --dbname="$RESTORE_URL" "$plain"
echo "Restore finished."
