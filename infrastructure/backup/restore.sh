#!/usr/bin/env bash
# Restores a backup file into an EMPTY database. It refuses to touch a database that already has tables
# unless you set CONFIRM_OVERWRITE=yes (this replaces what is there; take a fresh backup first).
# Usage: TARGET_DATABASE_URL=postgres://... infrastructure/backup/restore.sh backups/jdws-....dump
set -euo pipefail
file="${1:?Give the backup file to restore}"; : "${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL to the database to restore into}"
[ -f "$file" ] || { echo "No such file: $file" >&2; exit 1; }
if [ -f "$file.sha256" ]; then ( cd "$(dirname "$file")" && sha256sum --check --status "$(basename "$file").sha256" ) || { echo "Checksum does not match: the backup file is damaged." >&2; exit 1; }; fi
tables="$(psql "$TARGET_DATABASE_URL" -Atc "select count(*) from information_schema.tables where table_schema = 'public'")"
if [ "$tables" != "0" ] && [ "${CONFIRM_OVERWRITE:-}" != "yes" ]; then echo "Target already has $tables tables. Refusing. Set CONFIRM_OVERWRITE=yes to replace them." >&2; exit 1; fi
opts=(--no-owner --no-privileges --exit-on-error); [ "$tables" != "0" ] && opts+=(--clean --if-exists)
pg_restore "${opts[@]}" --dbname "$TARGET_DATABASE_URL" "$file"
echo "Restored $file into the target database."
