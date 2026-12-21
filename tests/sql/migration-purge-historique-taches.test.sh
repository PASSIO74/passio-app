#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# BANC — migrations/migration_purge_historique_taches_2026-12-21.sql
#
# Ce qu'il protège :
#   ① la tâche `purge_historique_taches` est planifiée UNE fois, chaque jour à
#     03:13 UTC, avec la rétention de 7 jours ; la commande est exactement
#     celle attendue ;
#   ② la première purge est faite PAR la migration : 8 jours partent, 6 jours
#     restent (la rétention est bornée des deux côtés), une exécution sans
#     heure de fin se juge à son heure de début, et la DERNIÈRE exécution de
#     chaque tâche reste quel que soit son âge (une tâche rare garde son statut) ;
#   ③ la commande planifiée, exécutée telle quelle comme pg_cron le ferait,
#     retire une vieille exécution et rend le nombre de lignes retirées ;
#   ④ une rétention de moins de 2 jours (ou nulle) est refusée ;
#   ⑤ la migration est rejouable (une seule tâche, rien d'autre ne part).
#     LIMITE : le simulacre de cron.job est unique sur `jobname` et
#     `cron.schedule` y fait un upsert — ce contrôle prouve que le rejeu ne lève
#     pas, il ne rougirait pas si l'on retirait le `cron.unschedule` ;
#   ⑥ ni anon ni authenticated ne purgent ni ne replanifient ;
#   ⑦ les mutants font LEVER le verdict par son message : planification
#     oubliée, tâche désactivée, première purge oubliée, purge qui emporte la
#     dernière exécution d'une tâche ;
#   ⑧ une tâche qui écrit sa PREMIÈRE exécution pendant la transaction ne fait
#     pas lever le verdict (elle n'a rien perdu : le compte monte).
# pg_cron n'existe pas dans un PostgreSQL nu : un schéma `cron` minimal le
# remplace (job, job_run_details, schedule, unschedule).
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
MIGRATION="$RACINE/migrations/migration_purge_historique_taches_2026-12-21.sql"
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$PGBIN" ] && PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo "❌ binaires serveur PostgreSQL introuvables"; exit 1; }
[ -f "$MIGRATION" ] || { echo "❌ migration introuvable"; exit 1; }

PORT=$(( 6990 + RANDOM % 50 ))
if [ "$(id -u)" -eq 0 ]; then
  id pgbanc >/dev/null 2>&1 || useradd -m pgbanc >/dev/null 2>&1
  BASE="$(su pgbanc -c 'mktemp -d -p ~')"; SU="su pgbanc -c"
else
  BASE="$(mktemp -d)"; SU="bash -c"
fi
lancer() { $SU "PATH='$PATH' $*"; }
nettoyer() { lancer "pg_ctl -D '$BASE/data' stop -m immediate" >/dev/null 2>&1; rm -rf "$BASE"; }
trap nettoyer EXIT
lancer "initdb -D '$BASE/data' -A trust -U postgres" >/dev/null 2>&1
lancer "pg_ctl -D '$BASE/data' -o \"-k $BASE -p $PORT -c listen_addresses=\" -l '$BASE/pg.log' start" >/dev/null 2>&1
for _ in $(seq 1 30); do psql -h "$BASE" -p "$PORT" -U postgres -c "select 1" >/dev/null 2>&1 && break; sleep 0.5; done

DB=historique
psql -h "$BASE" -p "$PORT" -U postgres -q -c "create database $DB" >/dev/null
Q() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
R() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -tA -q -v ON_ERROR_STOP=1 -c "begin; set local role $1; $2; commit;" 2>&1; }
FICHIER() { psql -h "$BASE" -p "$PORT" -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f "$1" 2>&1; }
RESTE() { Q "select coalesce(string_agg(return_message, ',' order by return_message), '') from cron.job_run_details"; }

# Décor : rôles et droits par défaut de Supabase, pg_cron minimal avec son historique.
Q "
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean not null default true);
create table cron.job_run_details (runid bigserial primary key, jobid bigint, status text, return_message text, start_time timestamptz, end_time timestamptz);
create function cron.schedule(p_nom text, p_horaire text, p_commande text) returns bigint language sql as \$\$
  insert into cron.job(jobname, schedule, command) values (p_nom, p_horaire, p_commande)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid \$\$;
create function cron.unschedule(p_id bigint) returns boolean language sql as \$\$ delete from cron.job where jobid = p_id returning true \$\$;
insert into cron.job (jobname, schedule, command) values ('veille', '*/5 * * * *', 'select 1'), ('rare', '0 0 1 * *', 'select 2'), ('encours', '* * * * *', 'select 3');
" >/dev/null
# Trois tâches. L'ordre d'insertion est l'ordre des exécutions (runid croissant).
SEMER() { Q "
truncate cron.job_run_details restart identity;
insert into cron.job_run_details (jobid, status, return_message, start_time, end_time) values
  (1, 'succeeded', 'A-30j', now() - interval '30 days', now() - interval '30 days'),
  (1, 'succeeded', 'A-8j',  now() - interval '8 days',  now() - interval '8 days'),
  (1, 'succeeded', 'A-6j',  now() - interval '6 days',  now() - interval '6 days'),
  (1, 'succeeded', 'A-1h',  now() - interval '1 hour',  now() - interval '1 hour'),
  (2, 'succeeded', 'B-60j', now() - interval '60 days', now() - interval '60 days'),
  (2, 'failed',    'B-40j', now() - interval '40 days', now() - interval '40 days'),
  (3, 'failed',    'C-9j-sans-fin', now() - interval '9 days', null),
  (3, 'running',   'C-2h-sans-fin', now() - interval '2 hours', null);" >/dev/null; }
SEMER

ok=0; ko=0
verif() { if [ "$2" = "$3" ]; then echo "  ✅ $1"; ok=$((ok+1)); else echo "  ❌ $1 — attendu « $3 », obtenu « $2 »"; ko=$((ko+1)); fi; }

FICHIER "$MIGRATION" >/dev/null
verif "① une tâche planifiée" "$(Q "select count(*) from cron.job where jobname = 'purge_historique_taches'")" "1"
verif "① chaque jour à 03:13 UTC" "$(Q "select schedule from cron.job where jobname = 'purge_historique_taches'")" "13 3 * * *"
verif "① la commande exacte" "$(Q "select command from cron.job where jobname = 'purge_historique_taches'")" "select public.purger_historique_taches(interval '7 days')"
verif "② la migration a purgé : 30 j et 8 j partent, 6 j reste ; sans heure de fin, 9 j part ; la dernière exécution de la tâche rare (40 j) reste" "$(RESTE)" "A-1h,A-6j,B-40j,C-2h-sans-fin"

# ③ pg_cron exécuterait la commande telle quelle : le banc fait de même. Le temps passe : l'exécution
# de 6 jours en a maintenant 9 (une exécution ajoutée après coup avec une vieille date serait, elle, la
# DERNIÈRE de sa tâche — le numéro d'exécution fait foi, comme dans pg_cron où il suit le temps).
Q "update cron.job_run_details set start_time = now() - interval '9 days', end_time = now() - interval '9 days' where return_message = 'A-6j'" >/dev/null
CMD="$(Q "select command from cron.job where jobname = 'purge_historique_taches'")"
verif "③ la commande planifiée rend le nombre de lignes retirées" "$(Q "$CMD")" "1"
verif "③ … et n'a retiré que l'exécution devenue trop vieille" "$(RESTE)" "A-1h,B-40j,C-2h-sans-fin"
verif "③ rejouée : plus rien à retirer" "$(Q "$CMD")" "0"

# ④ rétention trop courte
sortie="$(Q "select public.purger_historique_taches(interval '1 day')" || true)"
verif "④ 1 jour : refusé par son message" "$(printf '%s' "$sortie" | grep -c 'rétention < 2 jours refusée')" "1"
sortie="$(Q "select public.purger_historique_taches(null)" || true)"
verif "④ nulle : refusée" "$(printf '%s' "$sortie" | grep -c 'rétention < 2 jours refusée')" "1"
verif "④ … et rien n'est parti" "$(RESTE)" "A-1h,B-40j,C-2h-sans-fin"

FICHIER "$MIGRATION" >/dev/null
verif "⑤ rejouable : toujours UNE tâche" "$(Q "select count(*) from cron.job where jobname = 'purge_historique_taches'")" "1"
verif "⑤ … et le rejeu ne retire rien de plus" "$(RESTE)" "A-1h,B-40j,C-2h-sans-fin"

for role in anon authenticated; do
  if R "$role" "select public.purger_historique_taches(interval '7 days')" >/dev/null 2>&1; then verif "⑥ $role ne purge pas" "accepté" "refusé"; else verif "⑥ $role ne purge pas" "refusé" "refusé"; fi
  if R "$role" "select public.planifier_purge_historique_taches()" >/dev/null 2>&1; then verif "⑥ $role ne replanifie pas" "accepté" "refusé"; else verif "⑥ $role ne replanifie pas" "refusé" "refusé"; fi
done
verif "⑥ service_role replanifie" "$(R service_role "select (public.planifier_purge_historique_taches() like 'purge_historique_taches%')::text")" "true"
verif "⑥ service_role purge" "$(R service_role "select public.purger_historique_taches(interval '7 days')")" "0"

# ⑦ mutants — chacun repart d'une base sans la migration.
remettre() { Q "delete from cron.job where jobname = 'purge_historique_taches'; drop function if exists public.planifier_purge_historique_taches(); drop function if exists public.purger_historique_taches(interval);" >/dev/null; SEMER; }
MUTANT="$BASE/mutant.sql"

remettre
grep -v "^select public.planifier_purge_historique_taches() as planification;" "$MIGRATION" > "$MUTANT"; chmod a+r "$MUTANT"
sortie="$(FICHIER "$MUTANT" 2>&1 || true)"
verif "⑦ planification oubliée : le verdict lève par son message" "$(printf '%s' "$sortie" | grep -c "ECHEC : la tâche purge_historique_taches n'est pas planifiée une fois")" "1"
verif "⑦ … rien d'appliqué (ni fonction, ni purge)" "$(Q "select count(*) from pg_proc where proname in ('planifier_purge_historique_taches', 'purger_historique_taches')")|$(Q "select count(*) from cron.job_run_details")" "0|8"

remettre
Q "alter table cron.job alter column active set default false" >/dev/null
sortie="$(FICHIER "$MIGRATION" 2>&1 || true)"
verif "⑦ tâche désactivée : le verdict lève par son message" "$(printf '%s' "$sortie" | grep -c 'ECHEC : la tâche purge_historique_taches est désactivée')" "1"
Q "alter table cron.job alter column active set default true" >/dev/null

remettre
grep -v "^select public.purger_historique_taches(interval '7 days') as lignes_purgees;" "$MIGRATION" > "$MUTANT"; chmod a+r "$MUTANT"
sortie="$(FICHIER "$MUTANT" 2>&1 || true)"
verif "⑦ première purge oubliée : le verdict mesure qu'il reste du vieux" "$(printf '%s' "$sortie" | grep -c 'ECHEC : il reste des exécutions de plus de 7 jours')" "1"

remettre
sed "s/^     and d.runid not in (select max(x.runid) from cron.job_run_details x group by x.jobid);\$/;/" "$MIGRATION" > "$MUTANT"; chmod a+r "$MUTANT"
verif "⑦ (le mutant « purge trop large » diffère bien de la migration)" "$(cmp -s "$MIGRATION" "$MUTANT" && echo identique || echo different)" "different"
sortie="$(FICHIER "$MUTANT" 2>&1 || true)"
verif "⑦ purge qui emporte la dernière exécution d'une tâche : le verdict lève" "$(printf '%s' "$sortie" | grep -c 'ECHEC : une tâche a perdu sa dernière exécution')" "1"
verif "⑦ … et la transaction est défaite : les 8 exécutions sont là" "$(Q "select count(*) from cron.job_run_details")" "8"

# ⑧ une exécution d'une tâche NEUVE arrive entre la photo d'avant et le verdict.
remettre
awk '/^-- ── VERDICT/ { print "insert into cron.job_run_details (jobid, status, return_message, start_time, end_time) values (99, \047succeeded\047, \047D-neuve\047, now(), now());" } { print }' "$MIGRATION" > "$MUTANT"; chmod a+r "$MUTANT"
verif "⑧ (la variante porte bien l'exécution neuve)" "$(grep -c "D-neuve" "$MUTANT")" "1"
sortie="$(FICHIER "$MUTANT" 2>&1 || true)"
verif "⑧ une tâche qui écrit sa première exécution pendant la transaction : le verdict ne lève pas" "$(printf '%s' "$sortie" | grep -c 'ECHEC')|$(RESTE)" "0|A-1h,A-6j,B-40j,C-2h-sans-fin,D-neuve"

echo "Banc purge-historique-taches : $ok OK, $ko échec(s)"
[ "$ko" -eq 0 ]
