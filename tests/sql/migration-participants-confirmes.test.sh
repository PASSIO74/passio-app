#!/usr/bin/env bash
# Banc de migrations/migration_participants_confirmes_2026-11-30.sql sur un
# PostgreSQL natif JETABLE (même harnais que migration-rencontres-validation).
set -euo pipefail
RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -z "$PGBIN" ] || export PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo 'ECHEC : PostgreSQL natif requis'; exit 1; }
PORT=$((6300 + RANDOM % 200))
if [ "$(id -u)" -eq 0 ]; then
 id pgbanc >/dev/null 2>&1 || useradd -m pgbanc
 BASE="$(su pgbanc -c 'mktemp -d -p ~')"; SU='su pgbanc -c'
else BASE="$(mktemp -d)"; SU='bash -c'; fi
lancer() { $SU "PATH='$PATH' $*"; }
nettoyer() { lancer "pg_ctl -D '$BASE/data' stop -m immediate" >/dev/null 2>&1 || true; rm -rf "$BASE"; }
trap nettoyer EXIT
lancer "initdb -D '$BASE/data' -A trust -U postgres" >/dev/null
lancer "pg_ctl -D '$BASE/data' -o \"-k $BASE -p $PORT -c listen_addresses=\" -l '$BASE/pg.log' start" >/dev/null
export PGHOST="$BASE" PGPORT="$PORT" PGUSER=postgres PGDATABASE=passio_test_participants_confirmes
createdb "$PGDATABASE"
cd "$RACINE"
psql -X -q -v ON_ERROR_STOP=1 -f tests/sql/migration-participants-confirmes.test.sql
