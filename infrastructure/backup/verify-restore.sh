#!/usr/bin/env bash
# Proves a backup really works: restores it into a temporary database and compares row counts with the live one.
# Usage: DATABASE_URL=<live db> ADMIN_URL=<same server, database "postgres", may create databases> infrastructure/backup/verify-restore.sh [backup-file]
set -euo pipefail
: "${DATABASE_URL:?}"; : "${ADMIN_URL:?}"; here="$(cd "$(dirname "$0")" && pwd)"
file="${1:-$(ls -1t "${BACKUP_DIR:-./backups}"/jdws-*.dump | head -1)}"
name="jdws_verify_$(date +%s)"; psql "$ADMIN_URL" -qc "create database $name"
trap 'psql "$ADMIN_URL" -qc "drop database if exists $name" >/dev/null' EXIT
target="$(echo "$DATABASE_URL" | sed -E "s#/[^/?]+(\?|$)#/$name\1#")"
TARGET_DATABASE_URL="$target" "$here/restore.sh" "$file" >/dev/null
fail=0; printf '%-28s %10s %10s\n' table live restored
for t in $(psql "$DATABASE_URL" -Atc "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1"); do
  a="$(psql "$DATABASE_URL" -Atc "select count(*) from \"$t\"")"; b="$(psql "$target" -Atc "select count(*) from \"$t\"" 2>/dev/null || echo MISSING)"
  mark=""; [ "$a" = "$b" ] || { mark="  <-- DIFFERENT (rows added after the backup show up here)"; fail=1; }; printf '%-28s %10s %10s%s\n' "$t" "$a" "$b" "$mark"
done
[ "$fail" = 0 ] && echo "OK: every table matches." || { echo "Some tables differ. If the live database changed since the backup, take a new backup and run this again." >&2; exit 1; }
