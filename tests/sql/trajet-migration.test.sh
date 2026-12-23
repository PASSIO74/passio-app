#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════════════════
# BANC — un changement de base passe par la copie de test, puis par la production (2026-12-22)
#
# Le trajet RÉEL de scripts/appliquer-migration.mjs (`scripts/lib/trajet-migration.mjs`) contre deux bases
# PostgreSQL jetables, jouées comme deux projets Supabase au même niveau. La barrière (cible, revue,
# client servi) est éprouvée à part : tests/unit/barriere-migration.test.mjs.
#   ① un changement de structure passe par les deux, qui restent identiques ; une tâche qui appelle un
#      projet ne reste que sur la production ;
#   ② la copie refuse : la production ne bouge pas, et on dit que la copie a du retard ;
#   ③ un contrôle rouge sur la copie arrête tout, relance comprise ; `--sans-copie` passe, et se journalise ;
#   ④ la production refuse après la copie : relancée, la migration n'est pas rejouée sur la copie ;
#   ⑤ une réparation de lignes va droit à la production ;
#   ⑥ la réponse de la copie se perd : la production attend ;
#   ⑦ appliquée, défaite par son retour arrière, réappliquée : la copie suit jusqu'au bout.
#
#   bash tests/sql/trajet-migration.test.sh
#
# Prérequis : binaires serveur PostgreSQL 15+, Node 22. Ne touche AUCUNE base réelle.
# ══════════════════════════════════════════════════════════════════════════════
set -uo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
command -v node >/dev/null || { echo "❌ node introuvable"; exit 1; }

PORT=$(( 6800 + RANDOM % 80 ))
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

node "$RACINE/tests/sql/trajet-migration-runner.mjs" 127.0.0.1 "$PORT" "$TRAVAIL"
