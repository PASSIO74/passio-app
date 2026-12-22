#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════════════════
# BANC — scripts/recaler-copie-test.mjs : la copie de test au niveau de la production (2026-12-22)
#
# L'outil RÉEL contre deux bases PostgreSQL jetables, jouées comme deux projets Supabase : une
# production qui a reçu des migrations, une copie restée en arrière et qui a dérivé de son côté.
# Chaque genre d'élément comparé y porte un écart (manquant, différent, en trop), noms accentués,
# apostrophes, CRLF et « between » compris.
#   ① à blanc : les écarts sont dits, rien n'est envoyé ;
#   ② appliqué : structure identique, lignes gardées, production intacte, droits de colonne reposés
#      (`events.adresse` n'est privée que par eux), tâche de la production jamais recopiée ;
#   ③ rejoué : rien à faire ;
#   ④ la même transaction envoyée à la production : refusée par la base elle-même ;
#   ⑤ un retrait impossible annule tout : jamais de cascade.
#
#   bash tests/sql/recaler-copie-test.test.sh
#
# Prérequis : binaires serveur PostgreSQL 15+, Node 22. Ne touche AUCUNE base réelle.
# ══════════════════════════════════════════════════════════════════════════════
set -uo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
command -v node >/dev/null || { echo "❌ node introuvable"; exit 1; }

PORT=$(( 6900 + RANDOM % 80 ))
if [ "$(id -u)" -eq 0 ]; then
  id pgbanc >/dev/null 2>&1 || useradd -m pgbanc >/dev/null 2>&1
  BASE="$(su pgbanc -c 'mktemp -d -p ~')"
  SU="su pgbanc -c"
else
  BASE="$(mktemp -d)"
  SU="bash -c"
fi
TRAVAIL="$(mktemp -d)"
lancer() { $SU "PATH='$PATH' $*"; }
nettoyer() { lancer "pg_ctl -D '$BASE/data' stop -m immediate" >/dev/null 2>&1; rm -rf "$BASE" "$TRAVAIL"; }
trap nettoyer EXIT

lancer "initdb -D '$BASE/data' -A trust -U postgres -E UTF8 --locale=C" >/dev/null 2>&1
case "$(uname -s)" in MINGW*|MSYS*) SOCKET="" ;; *) SOCKET="-k $BASE" ;; esac
lancer "pg_ctl -D '$BASE/data' -o \"-p $PORT $SOCKET -c listen_addresses=127.0.0.1 -c timezone=UTC -c fsync=off\" -l '$BASE/pg.log' start" >/dev/null 2>&1 &
demarre=0
for _ in $(seq 1 60); do
  psql -h 127.0.0.1 -p "$PORT" -U postgres -d postgres -tA -c "select 1" >/dev/null 2>&1 && { demarre=1; break; }
  sleep 0.5
done
if [ "$demarre" -ne 1 ]; then
  echo "❌ le serveur PostgreSQL de test n'a pas démarré — aucun résultat n'est exploitable"
  [ -f "$BASE/pg.log" ] && tail -5 "$BASE/pg.log"
  exit 1
fi

node "$RACINE/tests/sql/recaler-copie-test-runner.mjs" 127.0.0.1 "$PORT" "$TRAVAIL"
