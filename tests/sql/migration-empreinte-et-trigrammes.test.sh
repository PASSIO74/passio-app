#!/usr/bin/env bash
# PostgreSQL jetable, socket Unix privé. Aucun accès à un projet Supabase.
set -euo pipefail
cd "$(dirname "$0")/../.."
MIGRATION=migrations/migration_empreinte_et_trigrammes_2026-12-23.sql
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -z "$PGBIN" ] || export PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo 'PostgreSQL natif requis'; exit 1; }
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS
export PGCLIENTENCODING=UTF8
serveur=()
if (( EUID == 0 )); then serveur=(runuser -u postgres --); fi
local_pg() { "${serveur[@]}" "$@"; }
BASE="$(local_pg mktemp -d /tmp/passio-empreinte.XXXXXXXX)"
PORT=$((6400 + RANDOM % 200))
nettoyer() {
  local_pg pg_ctl -D "$BASE/data" stop -m immediate >/dev/null 2>&1 || true
  [[ "$BASE" == /tmp/passio-empreinte.???????? ]] && rm -rf -- "$BASE"
}
trap nettoyer EXIT
local_pg initdb -D "$BASE/data" -A trust -U postgres --locale=C --encoding=UTF8 >/dev/null
local_pg pg_ctl -D "$BASE/data" -o "-k $BASE -p $PORT -c listen_addresses=" -l "$BASE/pg.log" start >/dev/null
sql() { psql -X -qAt -v ON_ERROR_STOP=1 -h "$BASE" -p "$PORT" -U postgres -d postgres "$@"; }

sql <<'SQL'
create role anon;
create role authenticated;
create role service_role;
create schema extensions;
create extension pgcrypto with schema extensions;
create extension pg_trgm with schema public;
grant usage on schema public, extensions to anon, authenticated, service_role;
create table public.passions (
  id text primary key, label text, emoji text, color text, popularity integer default 1,
  sort_order integer, status text, normalized_label text, aliases text[] default '{}',
  is_broad boolean default false, recherche text
);
create index passions_recherche_trgm on public.passions using gin(recherche gin_trgm_ops);
create index passions_normalized_trgm on public.passions using gin(normalized_label gin_trgm_ops);
create table public.profiles(username text, bio text);
create index profiles_username_trgm on public.profiles using gin(username gin_trgm_ops);
create index profiles_bio_trgm on public.profiles using gin(bio gin_trgm_ops);
insert into public.profiles(username,bio) values
  ('marche_nordique','Balades en ville'), ('cime','Amateur de marche'), ('mer','Kayak');
insert into public.passions(id,label,sort_order,status,normalized_label,aliases,recherche) values
  ('p1','Randonnée',1,'active','randonnee','{Marche}','randonnee marche'),
  ('p2','Course',2,'active','course','{Jogging}','course jogging'),
  ('p3','Randonnée',3,'inactive','randonnee','{}','randonnee');
grant select on public.passions, public.profiles to anon, authenticated, service_role;
SQL

# Isoler les trois définitions réelles sans exécuter les autres opérations historiques.
sed -n '/^create or replace function public\.commercial_empreinte(p text)[[:space:]]*$/,/^\$\$;[[:space:]]*$/p' \
  migrations/migration_direction_commerciale_2026-12-13.sql | sql
sed -n '/^create or replace function public\.unaccent_immutable(txt text)[[:space:]]*$/,/^\$\$;[[:space:]]*$/p' \
  migrations/migration_passions_plat.sql | sql
sed -n '/^create or replace function public\.rechercher_passions(q text, lim integer default 20)[[:space:]]*$/,/^end \$function\$;[[:space:]]*$/p' \
  migrations/migration_securite_p1_lectures_anonymes_2026-11-20.sql | sql
sql <<'SQL'
alter function public.unaccent_immutable(text) set search_path = '';
revoke all on function public.commercial_empreinte(text) from public;
grant execute on function public.commercial_empreinte(text) to service_role;
revoke all on function public.rechercher_passions(text,integer) from public;
grant execute on function public.rechercher_passions(text,integer) to anon, authenticated, service_role;
SQL

# Une nouvelle connexion à chaque mesure exclut les plans déjà résolus avant déplacement.
etat() {
  sql <<'SQL'
select e.extnamespace::regnamespace, coalesce(p.proconfig::text, 'absent')
  from pg_extension e, pg_proc p
 where e.extname='pg_trgm' and p.oid='public.commercial_empreinte(text)'::regprocedure;
SQL
}
invariants() {
  sql <<'SQL'
select oid, proowner, proacl, provolatile, prosecdef, prosrc
  from pg_proc where oid in ('public.commercial_empreinte(text)'::regprocedure,
                              'public.rechercher_passions(text,integer)'::regprocedure)
 order by oid;
select nspname, droit::text from pg_namespace cross join lateral unnest(nspacl) as droits(droit)
 where nspname in ('public','extensions') order by nspname, droit::text;
select c.oid, c.relfilenode, i.indclass, i.indisvalid, i.indisready, i.indislive
  from pg_index i join pg_class c on c.oid=i.indexrelid
 where i.indrelid in ('public.passions'::regclass, 'public.profiles'::regclass) order by c.oid;
SQL
}
verifier() {
  [[ "$1" == "$2" ]] || { echo "Échec du contrôle $3" >&2; exit 1; }
}
comportement() {
  local role resultats empreinte profils
  for role in anon authenticated service_role; do
    resultats="$(sql -c "set role $role; set search_path=pg_catalog;
      select q.mot, p.id, p.score
      from (values (1,'Randonnée'), (2,'randonnee'), (3,'randonee'), (4,'jogging')) q(n,mot)
      left join lateral public.rechercher_passions(q.mot,10) p on true order by q.n, p.id;")"
    verifier "$resultats" $'Randonnée|p1|0\nrandonnee|p1|0\nrandonee|p1|60\njogging|p2|20' "recherches $role"
    # La messagerie recherche les profils par ILIKE sur le pseudonyme ou la biographie.
    profils="$(sql -c "set role $role; set search_path=pg_catalog; set enable_seqscan=off;
      select username from public.profiles
       where username ilike '%MARCHE%' or bio ilike '%MARCHE%' order by username;")"
    verifier "$profils" $'cime\nmarche_nordique' "profils par pseudonyme et biographie $role"
  done
  empreinte="$(sql -c "set role service_role; set search_path=pg_catalog;
    select public.commercial_empreinte('  PASSIO-test  ') = encode(extensions.digest('passio-test','sha256'),'hex')
       and public.commercial_empreinte(null) = public.commercial_empreinte('');")"
  verifier "$empreinte" t "empreinte"
  verifier "$(invariants)" "$avant" "définitions, droits et index"
}
echec_attendu() {
  local sortie
  if sortie="$(sql -f "$MIGRATION" 2>&1)"; then echo "Échec attendu pour $1" >&2; exit 1; fi
  [[ "$sortie" == *"$1"* ]] || { echo "$sortie" >&2; exit 1; }
  verifier "$(etat)" "$initial" "annulation complète"
}

initial="$(etat)"
avant="$(invariants)"
verifier "$initial" 'public|absent' "configuration initiale"
comportement

sql -c 'revoke usage on schema extensions from anon;'
echec_attendu "USAGE de extensions requis"
verifier "$(sql -c "select has_schema_privilege('anon','extensions','USAGE');")" f "aucun octroi implicite"
sql -c 'grant usage on schema extensions to anon;'
echo 'OK – arrêt sans octroi de droits si le schéma cible est inaccessible'

# Lever une erreur une fois les deux DDL effectués, sans modifier la migration.
sql <<'SQL'
create function public.incident() returns event_trigger language plpgsql as $$
begin
  if exists (select 1 from pg_extension where extname='pg_trgm' and extnamespace='extensions'::regnamespace)
     and exists (select 1 from pg_proc where oid='public.commercial_empreinte(text)'::regprocedure
                 and 'search_path=""'=any(proconfig)) then
    raise exception 'incident-apres-transfert';
  end if;
end;
$$;
create event trigger incident on ddl_command_end when tag in ('ALTER EXTENSION')
  execute function public.incident();
SQL
echec_attendu "incident-apres-transfert"
sql -c 'drop event trigger incident; drop function public.incident();'
comportement
echo 'OK – incident après déplacement annulé intégralement'

for passage in 1 2; do
  verdict="$(sql -f "$MIGRATION")"
  verifier "$verdict" $'Empreinte commerciale avec chemin vide|OK\npg_trgm dans extensions|OK' "tableau de verdict"
  verifier "$(sql -c "select e.extnamespace='extensions'::regnamespace and 'search_path=\"\"'=any(p.proconfig)
    from pg_extension e, pg_proc p
    where e.extname='pg_trgm' and p.oid='public.commercial_empreinte(text)'::regprocedure;")" t "configuration finale"
  comportement
  echo "OK – passage $passage, recherches, empreinte, droits et index"
done
sed -n 's/^--| //p' "$MIGRATION" | sql
verifier "$(etat)" "$initial" "retour arrière documenté"
comportement
echo 'OK – retour arrière documenté'
