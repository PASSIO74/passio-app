#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════════════════
# BANC — migrations/migration_impressions_statistiques_2026-12-30.sql
# Impressions et statistiques des publications, façon LinkedIn.
#
# Sur un PostgreSQL jetable, avec la STRUCTURE de production (socle-production-2026-11-06.sql,
# aucune donnée) et des identités simulées (auteur public, auteur privé, abonné accepté,
# inconnus, compte bloqué, visiteur) :
#   ① la migration s'applique, son tableau de verdict ne porte aucun ÉCHEC, elle se rejoue ;
#   ② chaque règle est éprouvée sous l'identité concernée : ce qui se compte, ce qui ne se
#      compte pas, qui lit quoi (l'auteur, des nombres — jamais « qui a vu »), les bornes,
#      le seuil des passions, la purge du détail qui garde les totaux, la cascade.
#
#   bash tests/sql/migration-impressions-statistiques.test.sh
#
# Le socle date du 06/11 : `debit_compter` (posée depuis) y est recopiée, sans son plafond du
# jour (il lit `compte_recent`, hors sujet ici). Pas de pg_cron sur un PostgreSQL de banc : la
# planification de la purge y est dite « sans_cron » par le verdict.
# Prérequis : binaires serveur PostgreSQL. Ne touche AUCUNE base réelle (127.0.0.1, cluster neuf).
# ══════════════════════════════════════════════════════════════════════════════
set -uo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
SOCLE="$RACINE/tests/sql/fixtures/socle-production-2026-11-06.sql"
CAS="$RACINE/tests/sql/fixtures/cas-impressions-statistiques-2026-12-30.sql"
MIGRATION="$RACINE/migrations/migration_impressions_statistiques_2026-12-30.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
for f in "$SOCLE" "$CAS" "$MIGRATION"; do [ -f "$f" ] || { echo "❌ fichier introuvable : $f"; exit 1; }; done

PORT=$(( 6840 + RANDOM % 50 ))
if [ "$(id -u)" -eq 0 ]; then
  id pgbanc >/dev/null 2>&1 || useradd -m pgbanc >/dev/null 2>&1
  BASE="$(su pgbanc -c 'mktemp -d -p ~')"
  SU="su pgbanc -c"
  chmod -R a+rX "$RACINE/tests/sql/fixtures" "$RACINE/migrations" 2>/dev/null || true
else
  BASE="$(mktemp -d)"
  SU="bash -c"
fi
lancer() { $SU "PATH='$PATH' $*"; }
nettoyer() { lancer "pg_ctl -D '$BASE/data' stop -m immediate" >/dev/null 2>&1; rm -rf "$BASE"; }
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

QD()      { psql -h 127.0.0.1 -p "$PORT" -U postgres -d "$1" -tA -q -v ON_ERROR_STOP=1 -c "$2" 2>&1; }
FICHIER() { psql -h 127.0.0.1 -p "$PORT" -U postgres -d "$1" -tA -F '§' -q -v ON_ERROR_STOP=1 -f "$2" 2>&1; }

ok=0; ko=0
verifier() { if [ "$2" = "$3" ]; then ok=$((ok+1)); printf '  ✅ %s\n' "$1"; else ko=$((ko+1)); printf '  ❌ %s\n     attendu : %s\n     obtenu  : %s\n' "$1" "$3" "$2"; fi; }

QD postgres "create database banc" >/dev/null
if ! sortie="$(FICHIER banc "$SOCLE")"; then echo "❌ socle : $sortie" | head -5; exit 1; fi

# Fonction de production postérieure au socle (relue au catalogue le 2026-12-30), sans le plafond du jour.
QD banc "$(cat <<'SQL'
create table if not exists public.debit_ecritures (minute timestamptz not null, table_nom text not null, source text not null, n integer not null default 0, primary key (minute, table_nom, source));
create or replace function public.debit_compter(p_table text, p_source text, p_plafond integer) returns void
language plpgsql security definer set search_path to '' as $function$
declare v integer;
begin
  insert into public.debit_ecritures as d (minute, table_nom, source, n)
  values (pg_catalog.date_trunc('minute', pg_catalog.now()), p_table, p_source, 1)
  on conflict (minute, table_nom, source) do update set n = d.n + 1
  returning d.n into v;
  if v > p_plafond then
    raise exception 'rate limit: max % insertions/minute sur %', p_plafond, p_table using errcode = 'P0001';
  end if;
end $function$;
SQL
)" >/dev/null || { echo "❌ fonction de production postérieure au socle"; exit 1; }

echo "══ ① La migration s'applique, se vérifie, se rejoue ══"
sortie="$(FICHIER banc "$MIGRATION")"; code=$?
verifier "la migration s'applique" "$code" "0"
[ "$code" -ne 0 ] && printf '%s\n' "$sortie" | head -8
verifier "aucun ÉCHEC au tableau de verdict" "$(printf '%s\n' "$sortie" | grep -c '§ECHEC' || true)" "0"
verifier "le verdict porte ses 6 lignes OK" "$(printf '%s\n' "$sortie" | grep -c '§OK$' || true)" "6"
sortie2="$(FICHIER banc "$MIGRATION")"; code2=$?
verifier "la migration se rejoue" "$code2" "0"
[ "$code2" -ne 0 ] && printf '%s\n' "$sortie2" | head -8

echo "══ ② Les règles, sous chaque identité ══"
if ! sortie="$(FICHIER banc "$CAS")"; then echo "❌ cas : $sortie" | head -8; ko=$((ko+1)); else
  total="$(QD banc "select count(*) from banc.resultats")"
  ecarts="$(QD banc "select count(*) from banc.resultats where not ok")"
  verifier "$total cas, 0 écart" "$ecarts" "0"
  [ "$ecarts" != "0" ] && QD banc "select '     · ' || cas || ' — attendu ' || attendu || ', obtenu ' || coalesce(obtenu, 'nul') from banc.resultats where not ok order by n"
fi

echo
echo "verts : $ok · rouges : $ko"
[ "$ko" -eq 0 ]
