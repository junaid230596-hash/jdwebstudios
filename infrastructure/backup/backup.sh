#!/usr/bin/env bash
# Makes a compressed, verified copy of the whole database and keeps the newest N copies.
# Usage: DATABASE_URL=postgres://... infrastructure/backup/backup.sh
# Needs the PostgreSQL client tools (pg_dump, pg_restore). Copy the files OFF this machine afterwards.
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL to the database you want to back up}"
dir="${BACKUP_DIR:-./backups}"; keep="${BACKUP_KEEP:-14}"
umask 077; mkdir -p "$dir"
file="$dir/jdws-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --no-privileges --file "$file" "$DATABASE_URL"
pg_restore --list "$file" > /dev/null            # proves the file is readable
( cd "$dir" && sha256sum "$(basename "$file")" > "$(basename "$file").sha256" )
ls -1t "$dir"/jdws-*.dump | tail -n +"$((keep + 1))" | while read -r old; do rm -f "$old" "$old.sha256"; done
echo "Backup written: $file ($(du -h "$file" | cut -f1))"
