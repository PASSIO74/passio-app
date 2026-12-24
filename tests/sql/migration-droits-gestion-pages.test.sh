#!/usr/bin/env bash
# Banc PostgreSQL jetable (socket Unix privé, données synthétiques). Aucun accès à un projet Supabase.
# Applique la VRAIE migration_pages_pro_2026-12-17.sql sur un socle minimal, puis éprouve la migration
# des droits : anon ne peut plus appeler est_responsable_page / est_proprietaire_page, rien d'autre ne bouge.
# Les blocs SQL ci-dessous (socle, contrôles) sont du SQL pur, sans méta-commande psql : ils se rejouent
# tels quels dans PGlite. Seule l'extraction des fonctions historiques (sed) relève du shell.
set -euo pipefail
cd "$(dirname "$0")/../.."
MIGRATION=migrations/migration_droits_gestion_pages_2026-12-24.sql
PAGES=migrations/migration_pages_pro_2026-12-17.sql
[ -f "$MIGRATION" ] || { echo "Migration absente : $MIGRATION" >&2; exit 1; }
[ -f "$PAGES" ] || { echo "Migration absente : $PAGES" >&2; exit 1; }
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -z "$PGBIN" ] || export PATH="$PGBIN:$PATH"
command -v initdb >/dev/null || { echo 'PostgreSQL natif requis'; exit 1; }
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS
export PGCLIENTENCODING=UTF8
serveur=()
if (( EUID == 0 )); then serveur=(runuser -u postgres --); fi
local_pg() { "${serveur[@]}" "$@"; }
BASE="$(local_pg mktemp -d /tmp/passio-droits.XXXXXXXX)"
PORT=$((6600 + RANDOM % 200))
nettoyer() {
  local_pg pg_ctl -D "$BASE/data" stop -m immediate >/dev/null 2>&1 || true
  [[ "$BASE" == /tmp/passio-droits.???????? ]] && rm -rf -- "$BASE"
}
trap nettoyer EXIT
local_pg initdb -D "$BASE/data" -A trust -U postgres --locale=C --encoding=UTF8 >/dev/null
local_pg pg_ctl -D "$BASE/data" -o "-k $BASE -p $PORT -c listen_addresses=" -l "$BASE/pg.log" start >/dev/null
sql() { psql -X -qAt -v ON_ERROR_STOP=1 -h "$BASE" -p "$PORT" -U postgres -d postgres "$@"; }
verifier() { [[ "$1" == "$2" ]] || { echo "Échec du contrôle $3" >&2; exit 1; }; }

# ── Socle synthétique minimal : seulement ce que la vraie migration pages_pro référence ──
sql >/dev/null <<'SQL'
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create schema rencontres_prive;
create schema banc;
grant usage on schema public, auth, banc to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table auth.users (id uuid primary key, banned_until timestamptz);
create table public.comptes_en_suppression (user_id text primary key, statut text);
create table public.profiles (id text primary key, username text, identite_statut text not null default 'a_completer');
create table public.posts (id text primary key, author_id text);
grant select on public.posts to anon, authenticated;

-- Assistants du banc : assert, essai (code SQLSTATE ou 'ok'), n (nombre de lignes), phase courante.
create table banc.phase (nom text);
insert into banc.phase values ('avant');
create function banc.assert(ok boolean, msg text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'ECHEC banc : %', msg using errcode = 'P0001'; end if;
end $$;
create function banc.essai(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
create function banc.n(q text) returns bigint language plpgsql as $$
declare r bigint; begin execute q into r; return r; end $$;
grant select on banc.phase to anon, authenticated, service_role;
grant execute on all functions in schema banc to anon, authenticated, service_role;

-- Comptes synthétiques : propriétaire, admin, éditeur, tiers, compte à compléter.
insert into auth.users(id) values
  ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000a3'), ('00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000a5');
insert into public.profiles(id, username, identite_statut) values
  ('00000000-0000-0000-0000-0000000000a1', 'banc_proprio',   'declare'),
  ('00000000-0000-0000-0000-0000000000a2', 'banc_admin',     'declare'),
  ('00000000-0000-0000-0000-0000000000a3', 'banc_editeur',   'declare'),
  ('00000000-0000-0000-0000-0000000000a4', 'banc_tiers',     'declare'),
  ('00000000-0000-0000-0000-0000000000a5', 'banc_incomplet', 'a_completer');
SQL

# Les quatre fonctions historiques réelles (jamais recopiées), extraites par leurs bornes.
sed -n '/^create or replace function public\.unaccent_immutable(txt text)[[:space:]]*$/,/^\$\$;[[:space:]]*$/p' \
  migrations/migration_passions_plat.sql | sql >/dev/null
sed -n '/^create or replace function public\.passion_plier(p_texte text)[[:space:]]*$/,/^\$\$;[[:space:]]*$/p' \
  migrations/migration_passion_alias_creation.sql | sql >/dev/null
sed -n '/^create or replace function public\.suppression_de_mon_compte() returns boolean[[:space:]]*$/,/^\$fn\$;[[:space:]]*$/p' \
  migrations/migration_securite_lot1_2026-11-06.sql | sql >/dev/null
sed -n '/^create or replace function public\.refuser_ecriture_compte_en_suppression()[[:space:]]*$/,/^end \$\$;[[:space:]]*$/p' \
  migrations/migration_barriere_suppression_2026-09-15.sql | sql >/dev/null
verifier "$(sql -c "select to_regprocedure('public.unaccent_immutable(text)') is not null
  and to_regprocedure('public.passion_plier(text)') is not null
  and to_regprocedure('public.suppression_de_mon_compte()') is not null
  and to_regprocedure('public.refuser_ecriture_compte_en_suppression()') is not null;")" t "extraction des dépendances réelles"

sortie="$(sql -f "$PAGES")"
[[ "$sortie" != *ECHEC* ]] || { echo "$sortie" >&2; echo 'Contrôles de pages_pro en échec' >&2; exit 1; }
echo 'OK – socle jetable et migration pages_pro appliquée'
# Reproduire les droits du serveur sans lui donner ceux des utilisateurs.
sql -c 'grant execute on function public.est_responsable_page(text), public.est_proprietaire_page(text) to service_role;'

# ── Contrôles de comportement (SQL pur, rejouable ; la phase vient de banc.phase) ──
CONTROLES="$(cat <<'SQL'
reset role;
delete from public.pages where handle like 'banc%';

-- Droits d'exécution : seuls les deux contrôles visés se ferment à anon, et rien à PUBLIC.
select banc.assert(has_function_privilege('anon','public.est_responsable_page(text)','EXECUTE')
    = ((select nom from banc.phase) = 'avant'), 'anon / est_responsable_page selon la phase');
select banc.assert(has_function_privilege('anon','public.est_proprietaire_page(text)','EXECUTE')
    = ((select nom from banc.phase) = 'avant'), 'anon / est_proprietaire_page selon la phase');
select banc.assert(has_function_privilege('authenticated','public.est_responsable_page(text)','EXECUTE')
    and has_function_privilege('authenticated','public.est_proprietaire_page(text)','EXECUTE'),
    'authenticated garde les deux contrôles');
select banc.assert(has_function_privilege('service_role','public.est_responsable_page(text)','EXECUTE')
    and has_function_privilege('service_role','public.est_proprietaire_page(text)','EXECUTE'),
    'service_role garde les deux contrôles');
select banc.assert(has_function_privilege('anon','public.est_membre_page(text)','EXECUTE')
    and has_function_privilege('authenticated','public.est_membre_page(text)','EXECUTE'),
    'est_membre_page inchangée (lue par la policy page_membres_lecture)');
select banc.assert(not has_function_privilege('anon','public.creer_page(text,text,text,text,text)','EXECUTE')
    and has_function_privilege('authenticated','public.creer_page(text,text,text,text,text)','EXECUTE'),
    'creer_page inchangée');
select banc.assert(not exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
     where p.oid in ('public.est_responsable_page(text)'::regprocedure, 'public.est_proprietaire_page(text)'::regprocedure)
       and a.grantee = 0 and a.privilege_type = 'EXECUTE'), 'aucun droit PUBLIC sur les deux contrôles');

-- Propriétaire : crée deux pages par creer_page (identité déclarée).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
set role authenticated;
select banc.assert((select count(*) from public.creer_page('Banc Voile', 'club', 'sport', 'Page de test')) = 1, 'création 1');
select banc.assert((select count(*) from public.creer_page('Banc Jetable', 'association')) = 1, 'création 2');
reset role;
select banc.assert((select count(*) from public.page_membres m join public.pages p on p.id = m.page_id
    where p.handle in ('bancvoile','bancjetable') and m.role = 'proprietaire'
      and m.user_id = '00000000-0000-0000-0000-0000000000a1') = 2, 'propriétaire inscrit sur ses deux pages');
-- Membres ajoutés côté serveur : l'éditeur n'est pas affiché.
insert into public.page_membres(page_id, user_id, role, affiche)
  select id, '00000000-0000-0000-0000-0000000000a2', 'admin', true from public.pages where handle = 'bancvoile';
insert into public.page_membres(page_id, user_id, role, affiche)
  select id, '00000000-0000-0000-0000-0000000000a3', 'editeur', false from public.pages where handle = 'bancvoile';

-- Visiteur : lit les pages et les seuls membres affichés ; ne peut pas appeler les deux contrôles.
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select banc.assert((select count(*) from public.pages where handle like 'banc%') = 2, 'anon lit les pages');
select banc.assert((select count(*) from public.page_membres m join public.pages p on p.id = m.page_id
    where p.handle = 'bancvoile') = 2, 'anon ne voit que les membres affichés');
select banc.assert((select count(*) from public.page_membres where role = 'editeur') = 0, 'membre masqué invisible pour anon');
select banc.assert(banc.essai($q$select public.est_responsable_page('x')$q$)
    = case when (select nom from banc.phase) = 'avant' then 'ok' else '42501' end, 'anon / appel est_responsable_page');
select banc.assert(banc.essai($q$select public.est_proprietaire_page('x')$q$)
    = case when (select nom from banc.phase) = 'avant' then 'ok' else '42501' end, 'anon / appel est_proprietaire_page');
select banc.assert(banc.essai($q$select public.est_membre_page('x')$q$) = 'ok', 'anon appelle encore est_membre_page');
select banc.assert(banc.essai($q$select public.creer_page('Banc Anon', 'club')$q$) = '42501', 'anon ne crée pas de page');
select banc.assert(banc.essai($q$update public.pages set bio = 'x'$q$) = '42501', 'anon ne modifie pas');
select banc.assert(banc.essai($q$delete from public.pages$q$) = '42501', 'anon ne supprime pas');
reset role;

-- Tiers : lit comme un visiteur, ne gère rien, crée et supprime sa propre page.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', false);
set role authenticated;
select banc.assert((select count(*) from public.pages where handle like 'banc%') = 2, 'tiers lit les pages');
select banc.assert((select count(*) from public.page_membres m join public.pages p on p.id = m.page_id
    where p.handle = 'bancvoile') = 2, 'tiers ne voit que les membres affichés');
select banc.assert(not public.est_membre_page((select id from public.pages where handle = 'bancvoile'))
    and not public.est_responsable_page((select id from public.pages where handle = 'bancvoile'))
    and not public.est_proprietaire_page((select id from public.pages where handle = 'bancvoile')), 'tiers non membre');
select banc.assert(banc.n($q$with x as (update public.pages set bio = 'tiers' where handle = 'bancvoile' returning 1) select count(*) from x$q$) = 0, 'tiers ne modifie pas');
select banc.assert(banc.n($q$with x as (delete from public.pages where handle = 'bancvoile' returning 1) select count(*) from x$q$) = 0, 'tiers ne supprime pas');
select banc.assert((select count(*) from public.creer_page('Banc Tiers', 'independant')) = 1, 'tiers crée sa page');
select banc.assert(banc.n($q$with x as (delete from public.pages where handle = 'banctiers' returning 1) select count(*) from x$q$) = 1, 'tiers supprime sa page');
reset role;

-- Compte à compléter : creer_page refuse (identité requise), sans lien avec les deux contrôles.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a5', false);
set role authenticated;
select banc.assert(banc.essai($q$select public.creer_page('Banc Incomplet', 'club')$q$) = '42501', 'identité requise');
reset role;

-- Éditeur : voit tous les membres, ne gère ni ne supprime.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', false);
set role authenticated;
select banc.assert((select count(*) from public.page_membres m join public.pages p on p.id = m.page_id
    where p.handle = 'bancvoile') = 3, 'éditeur voit tous les membres de sa page');
select banc.assert(public.est_membre_page((select id from public.pages where handle = 'bancvoile'))
    and not public.est_responsable_page((select id from public.pages where handle = 'bancvoile'))
    and not public.est_proprietaire_page((select id from public.pages where handle = 'bancvoile')), 'rôle éditeur');
select banc.assert(banc.n($q$with x as (update public.pages set bio = 'editeur' where handle = 'bancvoile' returning 1) select count(*) from x$q$) = 0, 'éditeur ne modifie pas');
select banc.assert(banc.n($q$with x as (delete from public.pages where handle = 'bancvoile' returning 1) select count(*) from x$q$) = 0, 'éditeur ne supprime pas');
reset role;

-- Admin : gère, ne supprime pas.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
set role authenticated;
select banc.assert(public.est_membre_page((select id from public.pages where handle = 'bancvoile'))
    and public.est_responsable_page((select id from public.pages where handle = 'bancvoile'))
    and not public.est_proprietaire_page((select id from public.pages where handle = 'bancvoile')), 'rôle admin');
select banc.assert(banc.n($q$with x as (update public.pages set bio = 'admin' where handle = 'bancvoile' returning 1) select count(*) from x$q$) = 1, 'admin modifie');
select banc.assert(banc.n($q$with x as (delete from public.pages where handle = 'bancvoile' returning 1) select count(*) from x$q$) = 0, 'admin ne supprime pas');
reset role;

-- Propriétaire : modifie et supprime ; verification et handle restent fermés au client.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
set role authenticated;
select banc.assert(public.est_responsable_page((select id from public.pages where handle = 'bancvoile'))
    and public.est_proprietaire_page((select id from public.pages where handle = 'bancvoile')), 'rôle propriétaire');
select banc.assert(banc.n($q$with x as (update public.pages set bio = 'proprio' where handle = 'bancvoile' returning 1) select count(*) from x$q$) = 1, 'propriétaire modifie');
select banc.assert(banc.essai($q$update public.pages set verification = 'verifiee' where handle = 'bancvoile'$q$) = '42501', 'verification fermée');
select banc.assert(banc.essai($q$update public.pages set handle = 'autre' where handle = 'bancvoile'$q$) = '42501', 'handle fermé');
select banc.assert(banc.n($q$with x as (delete from public.pages where handle = 'bancjetable' returning 1) select count(*) from x$q$) = 1, 'propriétaire supprime');
reset role;
select banc.assert((select count(*) from public.pages where handle = 'bancvoile') = 1, 'la page conservée existe encore');
delete from public.pages where handle like 'banc%';
SQL
)"
controles() { sql -c "update banc.phase set nom = '$1'" && sql >/dev/null <<<"$CONTROLES"; }
# Droits d'exécution triés (l'ordre des entrées de proacl change après un revoke puis un grant).
acl() { sql -c "select coalesce(string_agg(p.proname || ':' || a.grantee || ':' || a.privilege_type, E'\n'
    order by p.proname, a.grantee, a.privilege_type), '')
  from pg_proc p, aclexplode(p.proacl) a
 where p.oid in ('public.est_responsable_page(text)'::regprocedure, 'public.est_proprietaire_page(text)'::regprocedure);"; }

controles avant
echo 'OK – état de départ : anon appelle encore les deux contrôles, accès par rôle conformes'
acl_depart="$(acl)"

# ── Échec atomique si un droit subsiste par héritage (PUBLIC) ──
for f in est_responsable_page est_proprietaire_page; do
  sql -c "grant execute on function public.$f(text) to public;"
  acl_public="$(acl)"
  if sortie="$(sql -f "$MIGRATION" 2>&1)"; then echo "Échec attendu : PUBLIC garde EXECUTE sur $f" >&2; exit 1; fi
  [[ "$sortie" == *"Droits effectifs inattendus"* ]] || { echo "$sortie" >&2; exit 1; }
  verifier "$(acl)" "$acl_public" "annulation complète avec PUBLIC sur $f"
  verifier "$(sql -c "select has_function_privilege('anon','public.$f(text)','EXECUTE');")" t "anon inchangé après l'échec ($f)"
  sql -c "revoke execute on function public.$f(text) from public;"
  verifier "$(acl)" "$acl_depart" "retour à l'état de départ ($f)"
done
echo 'OK – échec atomique en cas de droit hérité de PUBLIC'

sql -c 'create policy lecture_banc on public.pages for select to anon using (public.est_responsable_page(id));'
if sortie="$(sql -f "$MIGRATION" 2>&1)"; then echo "La règle de lecture devait bloquer la migration" >&2; exit 1; fi
[[ "$sortie" == *"Dépendance inattendue"* ]] || { echo "$sortie" >&2; exit 1; }
verifier "$(acl)" "$acl_depart" "droits préservés en cas de nouvelle dépendance"
sql -c 'drop policy lecture_banc on public.pages;'

# ── Deux passages (idempotence), puis retour arrière documenté et nouvelle application ──
appliquer() {
  local s; s="$(sql -f "$MIGRATION")"
  [[ "$s" == *"|OK" && "$s" != *ECHEC* ]] || { echo "$s" >&2; echo 'Contrôles de la migration en échec' >&2; exit 1; }
}
for passage in 1 2; do
  appliquer
  controles apres
  [[ "$passage" == 1 ]] && acl_apres="$(acl)" || verifier "$(acl)" "$acl_apres" "idempotence des droits"
  echo "OK – passage $passage, lectures publiques, rôles et droits"
done
sed -n 's/^--| //p' "$MIGRATION" | sql
verifier "$(acl)" "$acl_depart" "retour arrière (grant execute to anon)"
controles avant
echo 'OK – retour arrière : comportement de départ rétabli'
appliquer
controles apres
verifier "$(acl)" "$acl_apres" "nouvelle application après retour arrière"
echo 'OK – nouvelle application après retour arrière'
